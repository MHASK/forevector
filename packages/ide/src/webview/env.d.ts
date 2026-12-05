/** What the editor gives its webview's script to talk to the extension. */
// oxlint-disable-next-line @onnich/structure/no-mixed-case-acronym-identifiers -- VS Code's own name.
declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void
}
