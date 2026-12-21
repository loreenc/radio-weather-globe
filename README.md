# Radio Weather Globe

A 3D weather globe for radio amateurs, built for Merry Shipmas (Dec 13–20, 2026).

**Live demo:** https://radio-weather.aomz.eu.cc/

**Demo video (59s):** click the image to watch.

[![Radio Weather Globe demo](radio-weather-globe-demo-thumb.jpg)](radio-weather-globe-demo.mp4)

**What it does**
- A first screen that asks the receiver's question — "When can you next receive a weather satellite at 137.9 MHz? When do the balloons launch?" — with three entry chips (60-second tour / my next Meteor pass / Dubai in 3D) over a dark HUD-style interface
- A next-pass countdown at the top: your next receivable Meteor-M pass, computed in the browser, with times in UTC and local time
- Satellite clouds on a Cesium 3D globe (NOAA nowCOAST global infrared mosaic, keyless WMS, opacity slider)
- Live weather points (Open-Meteo: temperature, humidity, wind, cloud cover, pressure — click a city)
- Radiosonde launch stations with a countdown to the next worldwide launch window (balloons go up before the 00 / 12 UTC synoptic hours), and how to listen near 400–406 MHz
- Meteor-M2-3 / M2-4 LRPT pass predictions computed in the browser from fresh TLEs (SGP4 via satellite.js, cached with an age readout): AOS, max elevation, azimuth, LOS, daylight vs infrared-only, for any receiver location you enter as lat/lon or a Maidenhead grid square. Click a pass to fly to it and see the satellite's radio footprint on the globe
- A clearly labelled simulated receiver demo (synthetic sonde flight you can play, synthetic SIMxxx aircraft) so you can see what receiving looks like before you own an SDR
- "Fly to Dubai 3D": 18,787 OpenStreetMap building footprints extruded by height around the Burj Khalifa, appearing as you drill down, with switchable scenes — Day (warm sand-to-pearl buildings, afternoon sun, real shadows), Night (translucent ice-blue city, the default), and Rain / Snow weather effects you can combine with either
- "Take the tour": a 58-second guided camera flight with captions that walks the whole page
- Hybrid markers on the globe: 3D models for things with altitude and heading (the simulated sonde balloon, Meteor satellites, SIM aircraft — smoothly tweened, not jumping), a small 3D launch-station model on the ground for radiosonde stations, flat temperature-coloured dots for weather points, animated detail cards with rolling numeric values

**Why**
Radio amateurs already listen to the sky — weather balloons, weather satellites, aircraft. This page puts those signals on one globe so you can see what is overhead, what launches next, and when to point a 55 cm whip at 137.9 MHz.

**Data (public only, no keys, no personal reception data)**
- NOAA nowCOAST satellite imagery · Open-Meteo · Esri World Imagery · Re:Earth terrain · Buildings © OpenStreetMap contributors
- TLEs via tle.ivanstanojevic.me · CesiumJS · satellite.js
- Simulated traffic is generated in your browser and labelled SIMULATED. It is not ADS-B and not a real reception.

**Run locally**
```sh
python3 -m http.server 8000
# open http://localhost:8000
```

**Notes for receivers**
- Meteor-M LRPT: tune 137.900 MHz, check SatNOGS on the day (137.1 / 137.9 MHz, 72k / 80k symbol rate). A 55 cm whip is a quarter wave at 137 MHz; a V-dipole works better.
- Radiosondes: listen near 400–406 MHz around launch time; a balloon rises at about 5 m/s to roughly 28 km, bursts, and descends by parachute.
