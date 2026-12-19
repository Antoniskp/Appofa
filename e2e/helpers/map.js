// Count represented points at any zoom, including the contents of Leaflet clusters.
function countMapPoints(map) {
  return map.locator('.leaflet-marker-pane .leaflet-marker-icon').evaluateAll(markers =>
    markers.reduce((total, marker) => {
      const cluster = marker.getAttribute('aria-label')?.match(/^(\d+) locations$/);
      return total + (cluster ? Number(cluster[1]) : 1);
    }, 0));
}

module.exports = { countMapPoints };
