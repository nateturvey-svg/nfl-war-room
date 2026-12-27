// Plays the season out away from the page, so scrolling stays smooth while scores come in.
importScripts('sim.js' + location.search);
onmessage = (e) => postMessage({ id: e.data.id, odds: SEASON.outlook(e.data.job) });
