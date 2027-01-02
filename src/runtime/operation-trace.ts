/**
 * Operation trace for extracted runtime delegate modules (Cycle 7b L2).
 *
 * Each traced operation records a business metric (Prometheus exposition)
 * and a debug log line, without changing the delegated behavior.
 */

import { logger } from '../utils/logger.ts';
import { recordBusinessMetric } from '../utils/metrics.ts';

/** Record one operation on an extracted runtime delegate module. */
export function traceDelegateOperation(module: string, op: string): void {
  recordBusinessMetric('runtime_delegate_operations_total', { module, op });
  logger.debug('runtime delegate operation', { module, op });
}
