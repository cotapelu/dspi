// Stub implementations - these will be replaced with actual implementations
export function openThemePicker(ctx: any): void {
  ctx.add("Theme", "Theme picker not yet implemented");
}

export function openSettingsSubmenu(ctx: any): void {
  ctx.add("Settings", "Settings submenu not yet implemented");
}

export function openShowImagesSelector(ctx: any): void {
  ctx.add("Settings", "Show images selector not yet implemented");
}

export function openScopedModelsPicker(ctx: any): void {
  ctx.add("Scoped Models", "Scoped models picker not yet implemented");
}

export function openConfigSelector(ctx: any): void {
  ctx.add("Config", "Config selector not yet wired - requires DSH settings integration");
}

export function openTreeSelector(ctx: any): void {
  if (!ctx.runtime.session) {
    ctx.add("Error", "No active session. Run /resume or start a new conversation.");
    return;
  }
  ctx.add("Tree", "Tree selector not yet wired - requires session tree data");
}

export function openTrustSelector(ctx: any): void {
  ctx.add("Trust", "Trust selector not yet implemented");
}

export function openImportSession(ctx: any): void {
  ctx.add("Import", "Session import not yet wired - requires JSONL file picker");
}

export function reloadResources(ctx: any): void {
  ctx.add("Reload", "Resource reload not yet wired - requires DSH extension system");
}

export function pickModel(ctx: any): void {
  ctx.add("Model", "Model picker not yet implemented");
}

export function pickProviderModel(ctx: any, provider: string, _sessionId?: string): void {
  ctx.add("Model", `Provider model picker for ${provider} not yet implemented`);
}

export function signIn(ctx: any, _provider?: string): void {
  ctx.add("Login", "Login not yet implemented");
}

export function signOut(ctx: any, _provider?: string): void {
  ctx.add("Logout", "Logout not yet implemented");
}

export function openSessionActionPicker(ctx: any, action: string): void {
  ctx.add("Session", `Session action ${action} not yet implemented`);
}

export function openSessionPicker(ctx: any): void {
  ctx.add("Session", "Session picker not yet implemented");
}
