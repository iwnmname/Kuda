import { load } from '@2gis/mapgl';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { type Place, type Point } from './api';

export const defaultCenter = { longitude: 30.3158, latitude: 59.9391 };

type MapGL = Awaited<ReturnType<typeof load>>;
type MapView = { sdk: MapGL; map: InstanceType<MapGL['Map']> };
export type Bounds = ReturnType<MapView['map']['getBounds']>;
type Props = {
  onArea: (area: Bounds) => void;
  mapKey: string;
  places: Place[];
  active?: Place;
  onSelect: (place?: Place) => void;
  center: RefObject<Point>;
};

// ResizeObserver runs on first render and whenever the panel changes size.
function framePlaces(map: MapView['map'], points: number[][], active?: Place) {
  if (!points.length) return;
  if (active && active.longitude !== null && active.latitude !== null) {
    points = [[active.longitude, active.latitude]];
  }
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const southWest = [Math.min(...xs), Math.min(...ys)];
  const northEast = [Math.max(...xs), Math.max(...ys)];
  if (southWest[0] === northEast[0] && southWest[1] === northEast[1]) {
    map.setCenter(southWest);
    map.setZoom(16, { useHeightForAnimation: true });
  } else {
    map.fitBounds({ southWest, northEast }, { maxZoom: 16, padding: { top: 60, left: 34, right: 56, bottom: 45 } });
  }
}

export function PlacesMap({ mapKey, places, active, onSelect, center, onArea }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MapView>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let map: MapView['map'] | undefined;
    function fail() {
      if (!disposed) setFailed(true);
    }
    const timer = setTimeout(fail, 15000);
    load().then(sdk => {
      if (disposed || !container.current) return;
      const instance = new sdk.Map(container.current, {
        key: mapKey, center: [center.current.longitude, center.current.latitude], zoom: 12, lang: 'ru',
      });
      map = instance;
      instance.on('moveend', () => {
        const [longitude, latitude] = instance.getCenter();
        center.current = { longitude, latitude };
      });
      instance.on('styleloaderror', fail);
      instance.on('styleload', () => {
        clearTimeout(timer);
        if (!disposed) {
          setFailed(false);
          setView({ sdk, map: instance });
        }
      });
    }).catch(fail);
    return () => {
      disposed = true;
      clearTimeout(timer);
      map?.destroy();
    };
  }, [mapKey, center]);

  useEffect(() => {
    if (!view) return;
    const { sdk, map } = view;
    const points: number[][] = [];
    const offsets = new Map<string, number>();
    const markers = places.flatMap((place, i) => {
      if (place.latitude === null || place.longitude === null) return [];
      const coordinates = [place.longitude, place.latitude];
      points.push(coordinates);
      const key = coordinates.join(',');
      const offset = offsets.get(key) ?? 0;
      offsets.set(key, offset + 1);
      const html = document.createElement('a');
      const selected = place.id === active?.id;
      html.className = 'map-marker' + (selected ? ' is-active' : '');
      html.href = '#place-' + place.id;
      html.textContent = String(i + 1);
      html.title = place.name + ' · ' + place.address;
      html.setAttribute('aria-label', html.title + '. Показать рекомендацию');
      html.onclick = () => onSelect(place);
      return [new sdk.HtmlMarker(map, { coordinates, html, anchor: [18 + Math.ceil(offset / 2) * (offset % 2 ? 38 : -38), 40], zIndex: selected ? 2 : 1 })];
    });

    const resize = new ResizeObserver(() => {
      map.invalidateSize();
      framePlaces(map, points, active);
    });
    resize.observe(map.getContainer());
    return () => {
      resize.disconnect();
      markers.forEach(marker => marker.destroy());
    };
  }, [view, places, active, onSelect]);

  return <>
    <div className="panel-heading map-heading">
      <h2>Места на карте</h2>
      <button className="chip" disabled={!view || failed} onClick={() => view && onArea(view.map.getBounds())}>Искать здесь</button>
    </div>
    <div className="map" role="group" aria-label="Карта 2ГИС">
      <div className="map-canvas" ref={container} />
      {(!view || failed) && <div className="map-status" role="status">{failed
        ? 'Не удалось открыть карту 2ГИС. Попробуйте обновить страницу.' : 'Загружаем карту 2ГИС…'}</div>}
    </div>
    <div className="map-footer">
      {active?.latitude != null ? <><span>{active.name} · {active.address}</span>
        <button className="secondary-button" onClick={() => onSelect()}>Все места</button></>
        : 'На карте видны места, которые участники выбрали из подсказок 2ГИС.'}
    </div>
  </>;
}
