export function syncPcbComponentsList({ rawComps, existingComponents, boardWidthMm, getFootprintForComponent }) {
  const existingMap = new Map(existingComponents.map((c) => [c.instanceId, c]));
  let curX = 6;
  let curY = 6;
  let rowMaxH = 0;
  const margin = 3;

  return rawComps.map((sc) => {
    const existing = existingMap.get(sc.instanceId);
    const fp = getFootprintForComponent(sc);

    if (existing) {
      return {
        ...sc,
        xMm: existing.xMm,
        yMm: existing.yMm,
        rotation: existing.rotation || 0,
        footprint: fp
      };
    }

    const w = fp.widthMm || 20;
    const h = fp.heightMm || 20;

    if (curX + w + margin > boardWidthMm - margin && curX > 6) {
      curX = 6;
      curY += rowMaxH + 6;
      rowMaxH = 0;
    }

    const compObj = {
      ...sc,
      xMm: Number((curX + w / 2).toFixed(2)),
      yMm: Number((curY + h / 2).toFixed(2)),
      rotation: 0,
      footprint: fp
    };

    curX += w + 6;
    if (h > rowMaxH) rowMaxH = h;
    return compObj;
  });
}

export function generateProjectSilkscreenStamp(projectName = 'WireTool PCB', rev = 'v1.0') {
  const clean = String(projectName || 'WireTool PCB').trim().slice(0, 28);
  const dateStr = new Date().toISOString().slice(0, 10);
  return {
    id: `silk_${Date.now()}`,
    text: `${clean} · ${rev} · ${dateStr}`,
    xMm: 10,
    yMm: 74,
    layer: 'top',
    sizeMm: 1.4
  };
}
