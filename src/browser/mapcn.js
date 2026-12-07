let mapcnBundle;
function loadMapcn() {
  if (window.MapcnFarm) return Promise.resolve(window.MapcnFarm);
  mapcnBundle ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/mapcn/farm-map.js?v=20261207-imagery";
    script.onload = () => resolve(window.MapcnFarm);
    script.onerror = () => {
      mapcnBundle = null;
      script.remove();
      reject(Error("Farm map could not load. Reload and try again."));
    };
    document.head.append(script);
  });
  return mapcnBundle;
}

function farmBounds(geometry) {
  const rings =
    geometry.type === "MultiPolygon"
      ? geometry.coordinates.flat()
      : geometry.coordinates;
  const points = rings.flat();
  const west = Math.min(...points.map((p) => p[0])),
    east = Math.max(...points.map((p) => p[0]));
  const south = Math.min(...points.map((p) => p[1])),
    north = Math.max(...points.map((p) => p[1]));
  return {
    getWest: () => west,
    getEast: () => east,
    getSouth: () => south,
    getNorth: () => north,
    array: [
      [west, south],
      [east, north],
    ],
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  };
}

function mountMapcnFarm(target, options) {
  let instance,
    removed = false,
    raster,
    opacity;
  loadMapcn()
    .then((library) => {
      if (removed || !target.isConnected) return;
      instance = library.mount(target, options);
      if (raster) instance.setRaster(raster);
      if (opacity !== undefined) instance.setOpacity(opacity);
    })
    .catch((error) => {
      if (!removed) {
        target.textContent = error.message;
        target.setAttribute("role", "alert");
      }
    });
  return {
    remove() {
      removed = true;
      instance?.remove();
    },
    fit() {
      instance?.fit();
    },
    setRaster(value) {
      raster = value;
      instance?.setRaster(value);
    },
    setOpacity(value) {
      opacity = value;
      instance?.setOpacity(value);
    },
  };
}
