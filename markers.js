/**
 * Semantic 3D marker factory (pure Cesium native Entity composites, no GLB).
 * Design/code by Neon (Gemini), integrated 2026-12-14.
 * Local frame: +Y forward (nose/north), +X right (east), +Z up.
 * Types: weather | radiosonde | satellite | sim_radiosonde | aircraft
 */
(function (global) {
  'use strict';
  const PALETTE = {
    deepNavy: '#102A4C', royalBlue: '#1D4ED8', steelBlue: '#2B5EA8',
    skyBlue: '#7EB6F6', iceWhite: '#DCEBFF', slateLine: '#64748B',
    amber: '#F59E0B', amberBright: '#FBBF24'
  };
  const SCRATCH_HPR = new Cesium.HeadingPitchRoll(0, 0, 0);
  const SCRATCH_MAT3 = new Cesium.Matrix3();
  const SCRATCH_OFFSET = new Cesium.Cartesian3();
  const QUAT_IDENTITY = Cesium.Quaternion.clone(Cesium.Quaternion.IDENTITY);
  const QUAT_Z_TO_Y = Cesium.Quaternion.fromAxisAngle(Cesium.Cartesian3.UNIT_X, Cesium.Math.toRadians(-90));
  const QUAT_Z_TO_X = Cesium.Quaternion.fromAxisAngle(Cesium.Cartesian3.UNIT_Y, Cesium.Math.toRadians(90));
  const ELLIPSOID_STACKS = 10, ELLIPSOID_SLICES = 14, CYLINDER_SLICES = 12;
  const MIN_RADIUS = 100; // never 0: zero radius -> NaN normals -> render crash

  function makeColor(hex, alpha) {
    return Cesium.Color.fromCssColorString(hex).withAlpha(alpha === undefined ? 1.0 : alpha);
  }
  // Always unpack to a plain Cartesian3; never pass a Property object to
  // headingPitchRollQuaternion (NaN crash).
  function toCartesian3(pos) {
    if (!pos) return Cesium.Cartesian3.fromDegrees(0, 0, 0);
    if (pos instanceof Cesium.Cartesian3) return Cesium.Cartesian3.clone(pos);
    if (typeof pos.getValue === 'function') {
      const val = pos.getValue(Cesium.JulianDate.now());
      if (val instanceof Cesium.Cartesian3) return Cesium.Cartesian3.clone(val);
    }
    if (Array.isArray(pos)) return Cesium.Cartesian3.fromDegrees(pos[0], pos[1], pos[2] || 0);
    if (typeof pos.lon === 'number' && typeof pos.lat === 'number') {
      return Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, pos.height || 0);
    }
    throw new Error('createMarker: invalid position');
  }

  const BLUEPRINTS = {
    weather: [
      { shape: 'ellipsoid', offset: [0, 0, 5000], radii: [20000, 15000, 14000], color: PALETTE.iceWhite, alpha: 0.96 },
      { shape: 'ellipsoid', offset: [-17000, 0, 0], radii: [15000, 12000, 11000], color: PALETTE.skyBlue, alpha: 0.94 },
      { shape: 'ellipsoid', offset: [17000, 0, -1000], radii: [16000, 12500, 11000], color: PALETTE.iceWhite, alpha: 0.95 },
      { shape: 'ellipsoid', offset: [10000, -5000, 11000], radii: [10000, 10000, 10000], color: PALETTE.amberBright, alpha: 0.95 }
    ],
    radiosonde: [
      // teardrop envelope: main bulb + tapered lower cone + crown cap
      { shape: 'ellipsoid', offset: [0, 0, 30000], radii: [19000, 19000, 20000], color: PALETTE.iceWhite, alpha: 0.97 },
      { shape: 'cylinder', offset: [0, 0, 13500], length: 17000, topRadius: 15000, bottomRadius: 2600, color: PALETTE.iceWhite, alpha: 0.97 },
      { shape: 'ellipsoid', offset: [0, 0, 46500], radii: [9000, 9000, 7000], color: PALETTE.amber, alpha: 0.98 },
      { shape: 'cylinder', offset: [0, 0, 30000], length: 5200, topRadius: 19500, bottomRadius: 19500, color: PALETTE.royalBlue, alpha: 0.98 },
      { shape: 'cylinder', offset: [0, 0, 2000], length: 9000, topRadius: 2200, bottomRadius: 2200, color: PALETTE.slateLine, alpha: 0.95 },
      { shape: 'box', offset: [0, 0, -7000], dimensions: [15000, 15000, 12000], color: PALETTE.amber, alpha: 0.98 }
    ],
    satellite: [
      { shape: 'cylinder', offset: [0, 0, 0], length: 30000, topRadius: 12000, bottomRadius: 13000, color: PALETTE.steelBlue, alpha: 0.98 },
      { shape: 'cylinder', offset: [0, 0, -19500], length: 9000, topRadius: 11000, bottomRadius: 5500, color: PALETTE.amber, alpha: 0.98 },
      { shape: 'cylinder', offset: [0, 0, 0], localQuat: QUAT_Z_TO_X, length: 76000, topRadius: 2200, bottomRadius: 2200, color: PALETTE.amberBright, alpha: 0.98 },
      { shape: 'box', offset: [-36000, 0, 0], dimensions: [42000, 20000, 2400], color: PALETTE.deepNavy, alpha: 0.96 },
      { shape: 'box', offset: [36000, 0, 0], dimensions: [42000, 20000, 2400], color: PALETTE.deepNavy, alpha: 0.96 }
    ],
    sim_radiosonde: [
      { shape: 'ellipsoid', offset: [0, 0, 14000], radii: [19000, 19000, 20000], color: PALETTE.amber, alpha: 0.9 },
      { shape: 'cylinder', offset: [0, 0, -2500], length: 17000, topRadius: 15000, bottomRadius: 2600, color: PALETTE.amber, alpha: 0.9 },
      { shape: 'ellipsoid', offset: [0, 0, 30500], radii: [9000, 9000, 7000], color: PALETTE.iceWhite, alpha: 0.95 },
      { shape: 'cylinder', offset: [0, 0, 14000], length: 5200, topRadius: 19500, bottomRadius: 19500, color: PALETTE.iceWhite, alpha: 0.95 },
      { shape: 'box', offset: [0, 0, -16000], dimensions: [14000, 14000, 11000], color: PALETTE.deepNavy, alpha: 0.96 }
    ],
    aircraft: [
      { shape: 'cylinder', offset: [0, 0, 0], localQuat: QUAT_Z_TO_Y, length: 76000, topRadius: 5500, bottomRadius: 7200, color: PALETTE.iceWhite, alpha: 0.98 },
      { shape: 'cylinder', offset: [0, 45000, 0], localQuat: QUAT_Z_TO_Y, length: 14000, topRadius: 1800, bottomRadius: 5500, color: PALETTE.amber, alpha: 0.98 },
      { shape: 'box', offset: [0, 4000, -1000], dimensions: [86000, 18000, 3200], color: PALETTE.royalBlue, alpha: 0.98 },
      { shape: 'box', offset: [0, -32000, 1000], dimensions: [34000, 11000, 2600], color: PALETTE.deepNavy, alpha: 0.98 },
      { shape: 'box', offset: [0, -32000, 10000], dimensions: [3000, 14000, 18000], color: PALETTE.amber, alpha: 0.98 }
    ]
  };

  function buildGraphicsConfig(part, scale) {
    const material = makeColor(part.color, part.alpha);
    if (part.shape === 'ellipsoid') {
      return { ellipsoid: {
        radii: new Cesium.Cartesian3(part.radii[0] * scale, part.radii[1] * scale, part.radii[2] * scale),
        stackPartitions: ELLIPSOID_STACKS, slicePartitions: ELLIPSOID_SLICES,
        material: material, shadows: Cesium.ShadowMode.DISABLED } };
    }
    if (part.shape === 'box') {
      return { box: {
        dimensions: new Cesium.Cartesian3(part.dimensions[0] * scale, part.dimensions[1] * scale, part.dimensions[2] * scale),
        material: material, shadows: Cesium.ShadowMode.DISABLED } };
    }
    if (part.shape === 'cylinder') {
      return { cylinder: {
        length: Math.max(part.length * scale, MIN_RADIUS),
        topRadius: Math.max(part.topRadius * scale, MIN_RADIUS),
        bottomRadius: Math.max(part.bottomRadius * scale, MIN_RADIUS),
        slices: CYLINDER_SLICES, material: material, shadows: Cesium.ShadowMode.DISABLED } };
    }
    throw new Error('createMarker: unsupported shape ' + part.shape);
  }

  function createMarker(viewer, type, options) {
    const blueprint = BLUEPRINTS[type];
    if (!blueprint) throw new Error('createMarker: unknown type "' + type + '"');
    const opts = options || {};
    const scale = typeof opts.scale === 'number' && opts.scale > 0 ? opts.scale : 1.0;
    const name = opts.name || '';
    const description = opts.description || '';
    const initialShow = opts.show !== false;
    let currentPos = toCartesian3(opts.position);
    let currentHeadingDeg = typeof opts.headingDeg === 'number' ? opts.headingDeg : 0;

    const mainEntity = viewer.entities.add({
      id: opts.id, name: name, description: description, show: initialShow,
      position: Cesium.Cartesian3.clone(currentPos),
      label: { text: opts.labelText || name, show: false }
    });
    const parts = blueprint.map(function (part) {
      const localOffset = new Cesium.Cartesian3(part.offset[0] * scale, part.offset[1] * scale, part.offset[2] * scale);
      const childEntity = viewer.entities.add(Object.assign({
        parent: mainEntity, name: name, description: description, show: initialShow,
        position: Cesium.Cartesian3.clone(currentPos)
      }, buildGraphicsConfig(part, scale)));
      return { entity: childEntity, localOffset: localOffset, localQuat: part.localQuat || QUAT_IDENTITY };
    });

    function update(position, headingDeg) {
      if (position !== undefined && position !== null) currentPos = toCartesian3(position);
      if (typeof headingDeg === 'number' && isFinite(headingDeg)) currentHeadingDeg = headingDeg;
      SCRATCH_HPR.heading = Cesium.Math.toRadians(currentHeadingDeg);
      SCRATCH_HPR.pitch = 0; SCRATCH_HPR.roll = 0;
      const worldQuat = Cesium.Transforms.headingPitchRollQuaternion(currentPos, SCRATCH_HPR);
      Cesium.Matrix3.fromQuaternion(worldQuat, SCRATCH_MAT3);
      mainEntity.position = Cesium.Cartesian3.clone(currentPos);
      mainEntity.orientation = Cesium.Quaternion.clone(worldQuat);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        Cesium.Matrix3.multiplyByVector(SCRATCH_MAT3, p.localOffset, SCRATCH_OFFSET);
        p.entity.position = Cesium.Cartesian3.add(currentPos, SCRATCH_OFFSET, new Cesium.Cartesian3());
        p.entity.orientation = Cesium.Quaternion.multiply(worldQuat, p.localQuat, new Cesium.Quaternion());
      }
    }
    function setShow(visible) {
      const flag = Boolean(visible);
      mainEntity.show = flag;
      for (let i = 0; i < parts.length; i++) parts[i].entity.show = flag;
    }
    function destroy() {
      for (let i = 0; i < parts.length; i++) viewer.entities.remove(parts[i].entity);
      viewer.entities.remove(mainEntity);
    }
    update(currentPos, currentHeadingDeg);
    return { entity: mainEntity, update: update, setShow: setShow, destroy: destroy };
  }
  global.createMarker = createMarker;
})(typeof window !== 'undefined' ? window : globalThis);
