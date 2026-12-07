import { Component, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type {
  Map as MapLibreMap,
  ImageSource,
  StyleSpecification,
} from "maplibre-gl";
import { Map, MapControls, useMap } from "./components/map";

type Plot = { id: string; geometry: GeoJSON.Geometry; color: string };
type Bounds = [[number, number], [number, number]];
type Raster = { url: string; coordinates: [number, number][]; opacity: number };
type Options = {
  plots: Plot[];
  selected: number;
  bounds: Bounds;
  demo: boolean;
  onSelect: (index: number) => void;
  onError?: (message: string) => void;
};

const satelliteStyle: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: "raster",
      tiles: [
        "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      // Reuse covered imagery tiles when zooming beyond the provider's local coverage.
      maxzoom: 17,
      attribution:
        "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#7c8970" },
    },
    { id: "satellite", type: "raster", source: "satellite" },
  ],
};

class MapErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert">
        The map could not start. Enable browser graphics acceleration and
        reload.
      </p>
    ) : (
      this.props.children
    );
  }
}

function FarmLayers({
  options,
  onReady,
}: {
  options: Options;
  onReady: (map: MapLibreMap) => void;
}) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return;
    map.addSource("farm-plots", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: options.plots.map((plot, index) => ({
          type: "Feature",
          geometry: plot.geometry,
          properties: {
            index,
            color: plot.color,
            selected: index === options.selected,
          },
        })),
      },
    });
    map.addLayer({
      id: "farm-fill",
      type: "fill",
      source: "farm-plots",
      paint: {
        "fill-color": ["get", "color"],
        "fill-opacity": options.demo ? 0 : 0.65,
      },
    });
    map.addLayer({
      id: "farm-outline",
      type: "line",
      source: "farm-plots",
      paint: {
        "line-color": ["case", ["get", "selected"], "#ffffff", "#bfd8a6"],
        "line-width": ["case", ["get", "selected"], 3, 1],
      },
    });
    const click = (event: any) => {
      const index = event.features?.[0]?.properties?.index;
      if (Number.isInteger(index) && index !== options.selected)
        options.onSelect(index);
    };
    map.on("click", "farm-fill", click);
    map.on("mouseenter", "farm-fill", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "farm-fill", () => {
      map.getCanvas().style.cursor = "";
    });
    const error = (event: any) => {
      if (event.sourceId === "satellite")
        options.onError?.("Satellite imagery is temporarily unavailable.");
    };
    map.on("error", error);
    onReady(map);
    return () => {
      map.off("click", "farm-fill", click);
      map.off("error", error);
    };
  }, [map, isLoaded]);
  return (
    <MapControls
      position="top-left"
      className="farm-mapcn-controls"
      showZoom
      showCompass
      showFullscreen
    />
  );
}

function mount(container: HTMLElement, options: Options) {
  const root = createRoot(container);
  let map: MapLibreMap | null = null;
  let raster: Raster | null = null;
  let removed = false;
  const fit = () =>
    map?.fitBounds(options.bounds, { padding: 30, maxZoom: 20, duration: 0 });
  const updateRaster = () => {
    if (!map || !raster) return;
    const existing = map.getSource("farm-analysis") as ImageSource | undefined;
    if (existing)
      existing.updateImage({
        url: raster.url,
        coordinates: raster.coordinates,
      });
    else {
      map.addSource("farm-analysis", {
        type: "image",
        url: raster.url,
        coordinates: raster.coordinates,
      });
      map.addLayer(
        {
          id: "farm-analysis",
          type: "raster",
          source: "farm-analysis",
          paint: {
            "raster-opacity": raster.opacity,
            "raster-resampling": "nearest",
            "raster-fade-duration": 0,
          },
        },
        "farm-outline",
      );
    }
    map.setPaintProperty("farm-analysis", "raster-opacity", raster.opacity);
  };
  root.render(
    <MapErrorBoundary>
      <Map
        className="farm-mapcn-root"
        theme="light"
        styles={{ light: satelliteStyle, dark: satelliteStyle }}
        bounds={options.bounds}
        fitBoundsOptions={{ padding: 30, maxZoom: 20 }}
        maxZoom={20}
        scrollZoom={false}
        attributionControl={{ compact: true }}
      >
        <FarmLayers
          options={options}
          onReady={(instance) => {
            if (removed) return;
            map = instance;
            fit();
            updateRaster();
          }}
        />
      </Map>
    </MapErrorBoundary>,
  );
  return {
    remove() {
      removed = true;
      root.unmount();
      map = null;
    },
    fit,
    setRaster(next: Raster) {
      raster = next;
      updateRaster();
    },
    setOpacity(opacity: number) {
      if (raster) raster.opacity = opacity;
      if (map?.getLayer("farm-analysis"))
        map.setPaintProperty("farm-analysis", "raster-opacity", opacity);
    },
  };
}

(window as any).MapcnFarm = { mount };
