/**
 * Turn execution & streaming loop - extracted from editor.onSubmit in ui.ts.
 * This is the core streaming logic that handles:
 * - assistant reasoning deltas
 * - assistant text deltas
 * - tool execution updates (streaming args/results)
 * - session events (retry, compaction, branch summary, tool calls/results)
 */
export async function executeTurn(
  ctx: any,
  text: string,
  _fromQueue: boolean,
  _draft: string | undefined,
): Promise<void> {
  const ownsTurn = !ctx.running;
  if (ownsTurn) {
    ctx.running = true;
    ctx.statusContainer.show("working", { message: "Working" });
    ctx.programStatus.working();
  } else ctx.busy = true;
  ctx.update();

  void (async () => {
    let lastAssistant: string | undefined = ctx.lastAssistant;
    let liveAssistant: any = undefined;
    let liveText = "";
    let liveReasoning = "";
    let thinkingOnly = true;
    let streamedAnswer = false;
    let currentAttemptId: string | undefined;

    const ensureLiveAssistant = () => {
      if (liveAssistant === undefined || !ctx.transcript.children.includes(liveAssistant)) {
        liveAssistant = new (ctx as any).AssistantMessageComponent(
          undefined,
          ctx.hideThinkingBlock,
          (ctx as any).markdownTheme,
          "✻ Thought",
          1,
          [(ctx as any).mermaidTransformer],
        );
        ctx.transcript.addChild(liveAssistant);
      }
      return liveAssistant;
    };

    const renderLive = (streaming: boolean, stopReason?: "aborted" | "length" | "error") =>
      ensureLiveAssistant().updateContent(
        {
          content: [
            ...(liveReasoning.trim()
              ? [{ type: "thinking" as const, thinking: liveReasoning }]
              : []),
            ...(liveText.trim() ? [{ type: "text" as const, text: liveText }] : []),
          ],
          ...(stopReason === undefined ? {} : { stopReason }),
        },
        streaming,
      );

    try {
      const prompt = ctx.bashContext === "" ? text : `${ctx.bashContext}\n\n${text}`;
      ctx.bashContext = "";
      const result = await ctx.runtime.run(
        prompt,
        (notification: any) => {
          if (
            ownsTurn &&
            notification.method === "assistant.reasoning" &&
            notification.params.sessionId === ctx.runtime.session?.id
          ) {
            if (notification.params.attemptId !== currentAttemptId) {
              liveAssistant = undefined;
              liveText = "";
              liveReasoning = "";
              streamedAnswer = false;
              currentAttemptId = notification.params.attemptId;
            }
            liveReasoning += notification.params.text;
            if (ownsTurn && thinkingOnly)
              ctx.statusContainer.show("working", { message: "Thinking" });
            renderLive(true);
            ctx.tui.requestRender();
            return;
          }
          if (
            notification.method === "assistant.delta" &&
            notification.params.sessionId === ctx.runtime.session?.id
          ) {
            if (notification.params.attemptId !== currentAttemptId) {
              liveAssistant = undefined;
              liveText = "";
              liveReasoning = "";
              streamedAnswer = false;
              currentAttemptId = notification.params.attemptId;
            }
            liveText += notification.params.text;
            if (ownsTurn && thinkingOnly)
              ctx.statusContainer.show("working", { message: "Working" });
            thinkingOnly = false;
            streamedAnswer = true;
            renderLive(true);
            ctx.tui.requestRender();
            return;
          }
          if (notification.method === "tool_execution_update") {
            const { toolCallId, partialResult } = notification.params;
            const row = ctx.toolLog.findAny(toolCallId);
            if (row && partialResult?.args) {
              if (row instanceof (ctx as any).ToolRow) {
                row.updateArgs(partialResult.args);
              } else if (row instanceof (ctx as any).BashExecutionComponent) {
                row.updateArgs(partialResult.args);
              }
            } else if (row && partialResult?.content) {
              if (row instanceof (ctx as any).ToolRow) {
                row.updateResult(
                  typeof partialResult.content === "string"
                    ? partialResult.content
                    : JSON.stringify(partialResult.content),
                );
              } else {
                (row as any).appendOutput(
                  typeof partialResult.content === "string"
                    ? partialResult.content
                    : JSON.stringify(partialResult.content),
                );
              }
            }
            ctx.tui.requestRender();
            return;
          }
          if (notification.method === "tool_execution_start") {
            liveText = "";
            liveReasoning = "";
            streamedAnswer = false;
            const row = ctx.toolLog.findAny(notification.params.toolCallId);
            if (row instanceof (ctx as any).ToolRow) {
              row.setRunning();
            }
            ctx.tui.requestRender();
            return;
          }
          if (notification.method === "tool_execution_end") {
            ctx.tui.requestRender();
            return;
          }
          if (
            "sessionId" in notification.params &&
            notification.params.sessionId === ctx.runtime.session?.id &&
            notification.method === "session.event"
          ) {
            const event = notification.params.event;
            if (event.type === "assistant/attempt" && liveAssistant) {
              ctx.transcript.removeChild(liveAssistant);
              liveAssistant = undefined;
              liveText = "";
              liveReasoning = "";
              streamedAnswer = false;
              currentAttemptId = undefined;
            }
            const eventType: string = event.type;
            const data = (event as { data?: Record<string, unknown> }).data;
            if (eventType === "llm/retry") {
              ctx.statusContainer.show("retry", {
                retryCount: typeof data?.retry === "number" ? data.retry : 1,
                ...(typeof data?.maxRetries === "number" ? { maxAttempts: data.maxRetries } : {}),
                ...(typeof data?.delayMs === "number" ? { delayMs: data.delayMs } : {}),
              });
            } else if (eventType === "llm/retry-started" || eventType === "step/start") {
              if (ctx.running) ctx.statusContainer.show("working", { message: "Working" });
            } else if (eventType === "compaction/start") {
              ctx.statusContainer.show("compaction", { reason: "overflow" });
            } else if (eventType === "compaction/end") {
              if (ctx.running) ctx.statusContainer.show("working", { message: "Working" });
            } else if (eventType === "compaction/summary") {
              const summaryBlocks =
                (data?.summary as Array<{ type?: string; text?: string }>) ?? [];
              const summaryText = summaryBlocks
                .filter((b) => b?.type === "text" && typeof b.text === "string")
                .map((b) => b.text as string)
                .join("\n");
              const tokensBefore =
                typeof data?.shadowedTokenCount === "number" ? data.shadowedTokenCount : 0;
              if (summaryText.trim()) {
                ctx.transcript.addChild(
                  new (ctx as any).CompactionSummaryMessageComponent({
                    summary: summaryText,
                    tokensBefore,
                  }),
                );
                ctx.tui.requestRender();
              }
            } else if (eventType === "branch_summary") {
              ctx.transcript.addChild(
                new (ctx as any).BranchSummaryMessageComponent({
                  summary:
                    typeof data?.summary === "string"
                      ? data.summary
                      : JSON.stringify(data?.summary ?? ""),
                }),
              );
              ctx.tui.requestRender();
            } else if (eventType === "tool/call") {
              const { eventText } = require("../runtime-events.ts");
              const output = eventText(notification);
              if (output && output.kind === "tool") {
                const row = ctx.toolLog.record(output, ctx.tui);
                if (row) ctx.transcript.addChild(row);
              }
            } else if (eventType === "tool/result") {
              const { eventText } = require("../runtime-events.ts");
              const output = eventText(notification);
              if (output && (output.kind === "result" || output.kind === "error")) {
                const row = ctx.toolLog.record(output, ctx.tui);
                if (row) {
                  if (row instanceof (ctx as any).ToolRow) {
                    ctx.transcript.addChild(row);
                  }
                }
              }
            }
          }
        },
        ctx.pendingFiles,
      );

      if (result.finishReason === "completed") {
        ctx.pendingFiles = [];
        if (/^\/effort\s+\S/.test(text.trim())) await ctx.persistSelection();
      }
      if (
        (await import("./ui-helpers.ts")).answerNeedsNotice({
          streamed: streamedAnswer,
          finalResponse: result.finalResponse,
          lastAssistant,
        })
      )
        ctx.add(result.finishReason === "error" ? "Error" : "dsh", result.finalResponse);
      else if (result.finishReason === "error") ctx.add("Error", "dsh reported an error.");

      if (liveAssistant !== undefined) {
        let events: any[] = [];
        try {
          events = await ctx.runtime.history();
        } catch (error) {
          ctx.add(
            "Error",
            `Could not read session history: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
        const final = events.findLast((item: any) => item.type === "assistant/message");
        const stop =
          final?.type === "assistant/message" && final.data.interrupted === true
            ? "aborted"
            : result.finishReason === "error"
              ? "error"
              : undefined;
        renderLive(false, stop);
        ctx.lastAssistant = liveText;
        liveAssistant = undefined;
      }
    } catch (error) {
      if (!ctx.closing) ctx.add("Error", error instanceof Error ? error.message : String(error));
    } finally {
      if (ownsTurn) {
        liveAssistant = undefined;
        ctx.running = false;
        ctx.statusContainer.show("idle", { message: "Ready" });
        ctx.programStatus.done();
      } else ctx.busy = false;
      ctx.tui.requestRender();
      if (ownsTurn && !ctx.closing) ctx.drainQueue();
      if (!ctx.closing) await ctx.refreshStats();
    }
  })();
}
