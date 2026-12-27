export const view = element("#view");

export function element<T extends HTMLElement = HTMLElement>(
  selector: string,
): T {
  const match = document.querySelector<T>(selector);
  if (!match) throw new Error("Missing element: " + selector);
  return match;
}

export const esc = (value: unknown) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function formText(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
}
