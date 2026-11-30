export async function startNewConversation(ctx: any, clearScreen: boolean): Promise<void> {
  ctx.bashContext = "";
  if (clearScreen) {
    ctx.transcript.clear();
    ctx.scroll.scrollToEnd();
    ctx.tui.resetTextSelection();
    ctx.update();
  }
  if (!ctx.route.model) {
    void ctx.pickModel();
    return;
  }
  await ctx.connect(
    { provider: ctx.route.provider, model: ctx.route.model },
    { keepTranscript: true },
  );
  if (ctx.closing || !ctx.runtime.session) return;
  ctx.add("New conversation", ctx.runtime.session.id);
  ctx.scroll.scrollToEnd();
  ctx.update();
}
