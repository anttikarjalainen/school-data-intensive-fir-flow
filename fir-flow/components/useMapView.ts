"use client";
/**
 * Zoom and pan for the SVG map (AirspaceMap).
 *
 * - Mouse wheel zooms around the mouse pointer. The + / − buttons zoom around the centre.
 * - Dragging with the mouse or one finger moves the map.
 * - A short press without movement is still a click, so aircraft can be selected.
 *
 * The view is the SVG viewBox. Aircraft are drawn in map coordinates, so the
 * 2-second position updates never change the user's zoom, and zooming never
 * moves the aircraft.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent, type MouseEvent, type RefObject } from "react";

export type View = { x: number; y: number; w: number; h: number };
export type Point = [number, number];

const MAX_ZOOM_IN = 8; // compared with the default view
const DRAG_THRESHOLD_PX = 4; // a smaller movement is a click, not a drag
const BUTTON_ZOOM_STEP = 1.5;

// The last view, so the map keeps its zoom when you switch pages and come back.
let rememberedView: View | null = null;

/** Keeps the zoom between the limits and the view inside the area that has map data. */
function clampView(view: View, home: View, world: View): View {
  const w = Math.min(Math.max(view.w, home.w / MAX_ZOOM_IN), world.w);
  const h = w * (home.h / home.w); // the view always has the same shape as the default view
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  return { x: keepInside(cx - w / 2, w, world.x, world.w), y: keepInside(cy - h / 2, h, world.y, world.h), w, h };
}

/** Moves a span [start, start + size] inside [min, min + range]; centres it if it is bigger. */
function keepInside(start: number, size: number, min: number, range: number) {
  if (size >= range) return min + (range - size) / 2;
  return Math.min(Math.max(start, min), min + range - size);
}

/** Zooms by `factor` (> 1 zooms in) so that the map point `at` stays under the pointer. */
function zoomView(view: View, factor: number, at: Point, home: View, world: View): View {
  const w = clampView({ ...view, w: view.w / factor }, home, world).w;
  const f = view.w / w; // the factor that is left after the zoom limits
  return clampView(
    { x: at[0] - (at[0] - view.x) / f, y: at[1] - (at[1] - view.y) / f, w, h: view.h / f },
    home,
    world,
  );
}

const centreOf = (view: View): Point => [view.x + view.w / 2, view.y + view.h / 2];

export function useMapView(svgRef: RefObject<SVGSVGElement | null>, home: View, world: View) {
  const [view, setView] = useState<View>(() => rememberedView ?? home);

  const update = useCallback(
    (change: (current: View) => View) => setView((current) => clampView(change(current), home, world)),
    [home, world],
  );

  useEffect(() => {
    rememberedView = view;
  }, [view]);

  /** Browser pixel position → map coordinates. */
  const toMapPoint = useCallback(
    (clientX: number, clientY: number): Point | null => {
      const matrix = svgRef.current?.getScreenCTM();
      if (!matrix) return null;
      const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
      return [p.x, p.y];
    },
    [svgRef],
  );

  // Mouse wheel. React's onWheel cannot stop the page from scrolling, so the
  // listener is added by hand with passive: false.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY; // Firefox reports lines
      const at = toMapPoint(event.clientX, event.clientY);
      update((current) => zoomView(current, Math.exp(-pixels * 0.002), at ?? centreOf(current), home, world));
    }
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [svgRef, toMapPoint, update, home, world]);

  // Dragging.
  const drag = useRef<{ pointerId: number; x: number; y: number; start: View; moved: boolean } | null>(null);
  const ignoreNextClick = useRef(false);

  const pointerHandlers = {
    onPointerDown(event: PointerEvent<SVGSVGElement>) {
      if (event.button !== 0 || drag.current) return;
      drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: view, moved: false };
    },
    onPointerMove(event: PointerEvent<SVGSVGElement>) {
      const d = drag.current;
      if (!d || d.pointerId !== event.pointerId) return;
      const dx = event.clientX - d.x;
      const dy = event.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        d.moved = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      const pixelsPerUnit = event.currentTarget.getScreenCTM()?.a ?? 1;
      update(() => ({ ...d.start, x: d.start.x - dx / pixelsPerUnit, y: d.start.y - dy / pixelsPerUnit }));
    },
    onPointerUp(event: PointerEvent<SVGSVGElement>) {
      if (drag.current?.pointerId !== event.pointerId) return;
      ignoreNextClick.current = drag.current.moved; // the end of a drag is not a click on an aircraft
      drag.current = null;
    },
    onPointerCancel() {
      drag.current = null;
    },
    onClickCapture(event: MouseEvent<SVGSVGElement>) {
      if (!ignoreNextClick.current) return;
      ignoreNextClick.current = false;
      event.stopPropagation();
    },
  };

  return {
    view,
    /** How much bigger one map unit is than in the default view. Icons and text are multiplied by this to keep their size. */
    unit: view.w / home.w,
    pointerHandlers,
    zoomIn: () => update((current) => zoomView(current, BUTTON_ZOOM_STEP, centreOf(current), home, world)),
    zoomOut: () => update((current) => zoomView(current, 1 / BUTTON_ZOOM_STEP, centreOf(current), home, world)),
    reset: () => update(() => home),
    /** Zooms so that all the points fit, with some space around them. */
    fit(points: Point[]) {
      if (points.length === 0) return update(() => home);
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const margin = 40;
      const minX = Math.min(...xs) - margin, maxX = Math.max(...xs) + margin;
      const minY = Math.min(...ys) - margin, maxY = Math.max(...ys) + margin;
      const w = Math.max(maxX - minX, (maxY - minY) * (home.w / home.h), home.w / 3);
      const h = w * (home.h / home.w);
      update(() => ({ x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h }));
    },
    /** Moves the map (same zoom) so that the point is visible, if it is not already. */
    showPoint(point: Point) {
      update((current) => {
        const insetX = current.w * 0.1, insetY = current.h * 0.1;
        const visible =
          point[0] > current.x + insetX && point[0] < current.x + current.w - insetX &&
          point[1] > current.y + insetY && point[1] < current.y + current.h - insetY;
        return visible ? current : { ...current, x: point[0] - current.w / 2, y: point[1] - current.h / 2 };
      });
    },
  };
}
