import { desc, eq } from 'drizzle-orm';
import type {
  AnalysisRunDTO,
  AnalysisRunStatus,
  RoutingDecision,
  ToolCallRecord,
} from '@scamcase/shared';
import { db } from '../db/pool';
import { analysisRuns } from '../db/schema';

export const analysisRunRepository = {
  async listByCase(caseId: string): Promise<AnalysisRunDTO[]> {
    const rows = await db
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.caseId, caseId))
      .orderBy(desc(analysisRuns.createdAt))
      .limit(20);

    return rows.map((r) => ({
      id: r.id,
      caseId: r.caseId,
      status: r.status as AnalysisRunStatus,
      routingDecision: r.routingDecision as RoutingDecision | null,
      toolCalls: Array.isArray(r.toolCallsJson) ? r.toolCallsJson : [],
      errorMessage: r.errorMessage,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    }));
  },

  async createRunning(caseId: string): Promise<string> {
    const rows = await db
      .insert(analysisRuns)
      .values({
        caseId,
        status: 'running',
      })
      .returning({ id: analysisRuns.id });
    return rows[0]!.id;
  },

  async completeRun(
    runId: string,
    routingDecision: RoutingDecision,
    toolCalls: ToolCallRecord[]
  ): Promise<void> {
    await db
      .update(analysisRuns)
      .set({
        status: 'completed',
        routingDecision,
        toolCallsJson: toolCalls,
        completedAt: new Date(),
      })
      .where(eq(analysisRuns.id, runId));
  },

  async failRun(
    runId: string,
    errorMessage: string,
    routingDecision: RoutingDecision | null = null,
    toolCalls: ToolCallRecord[] = []
  ): Promise<void> {
    await db
      .update(analysisRuns)
      .set({
        status: 'failed',
        routingDecision,
        toolCallsJson: toolCalls,
        errorMessage,
        completedAt: new Date(),
      })
      .where(eq(analysisRuns.id, runId));
  },
};
