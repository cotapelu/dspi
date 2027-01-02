/**
 * Search line shown under the tree while a query is active.
 */
import { truncateToWidth } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { TreeList } from './tree-selector-list.ts';
export class SearchLine {
  treeList: TreeList;
  constructor(treeList: TreeList) {
    this.treeList = treeList;
  }
  invalidate(): void {}
  render(width: number): string[] {
    const query = this.treeList.getSearchQuery();
    if (query) {
      return [
        truncateToWidth(
          `  ${theme.fg('muted', 'Type to search:')} ${theme.fg('accent', query)}`,
          width
        ),
      ];
    }
    return [truncateToWidth(`  ${theme.fg('muted', 'Type to search:')}`, width)];
  }
  handleInput(_keyData: string): void {}
}
