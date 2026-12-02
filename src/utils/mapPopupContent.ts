/** Leaflet accepts DOM content: database labels must never be parsed as HTML. */
export function createPlacePopup(name: string, kind: string, sourceStatus: string): HTMLElement {
  const root = document.createElement("div");
  root.style.fontSize = "12px";
  const heading = document.createElement("strong");
  heading.textContent = name;
  root.append(heading, document.createElement("br"), document.createTextNode(`${kind} · ${sourceStatus}`));
  return root;
}

export function createPulsePopup(
  name: string,
  story: string | undefined,
  signals: readonly { value: number; icon: string; label: string }[],
): HTMLElement {
  const root = document.createElement("div");
  root.style.cssText = "font-family:serif;min-width:160px;text-align:center;padding:4px 0";
  const heading = document.createElement("p");
  heading.style.cssText = "font-size:12px;font-weight:500;margin:0 0 2px";
  heading.textContent = name;
  const description = document.createElement("p");
  description.style.cssText = "font-size:9px;color:#888;margin:0 0 4px;font-style:italic";
  description.textContent = story ?? "";
  const details = document.createElement("div");
  details.style.cssText = "font-size:10px;line-height:1.6;color:#999";
  signals.filter(signal => signal.value > 0).forEach((signal, index) => {
    if (index > 0) details.append(document.createElement("br"));
    details.append(document.createTextNode(`${signal.icon} ${signal.value} ${signal.label}`));
  });
  root.append(heading, description, details);
  return root;
}
