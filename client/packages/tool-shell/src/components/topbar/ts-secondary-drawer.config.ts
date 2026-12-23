// packages/tool-shell/src/components/topbar/ts-secondary-drawer.config.ts
import { SecondaryDrawerPanel } from '../../services/tool-auth.service';

export type SecondaryDrawerActionType = 'panel' | 'share' | 'feedback' | 'link';

export interface SecondaryDrawerItemConfig {
  readonly id: string;
  readonly label: string;
  readonly labelKey: string;
  readonly description: string;
  readonly descriptionKey: string;
  readonly altDescriptionKey?: string;
  readonly icon: string;
  readonly actionType: SecondaryDrawerActionType;
  readonly panel?: Exclude<SecondaryDrawerPanel, null>;
  readonly useToolsHomeHref?: boolean;
}

/**
 * Single data-driven configuration array for the secondary quick panel.
 * Order: Saved tools, Share, Languages, Feedback, Get help, All tools.
 * Suggested tools was removed because it is covered by the tool Related tab.
 */
export const SECONDARY_DRAWER_ITEMS: readonly SecondaryDrawerItemConfig[] = [
  {
    id: 'saved-tools',
    label: 'shell.drawer.savedToolsTitle',
    labelKey: 'shell.drawer.savedToolsTitle',
    description: 'shell.drawer.savedToolsDesc',
    descriptionKey: 'shell.drawer.savedToolsDesc',
    icon: 'bookmark',
    actionType: 'panel',
    panel: 'saved',
  },
  {
    id: 'share',
    label: 'shell.drawer.shareTitle',
    labelKey: 'shell.drawer.shareTitle',
    description: 'shell.drawer.shareDesc',
    descriptionKey: 'shell.drawer.shareDesc',
    icon: 'link',
    actionType: 'panel',
    panel: 'share',
  },
  {
    id: 'languages',
    label: 'shell.drawer.languagesTitle',
    labelKey: 'shell.drawer.languagesTitle',
    description: 'shell.drawer.languagesDesc',
    descriptionKey: 'shell.drawer.languagesDesc',
    icon: 'languages',
    actionType: 'panel',
    panel: 'languages',
  },
  {
    id: 'feedback',
    label: 'shell.drawer.feedbackTitle',
    labelKey: 'shell.drawer.feedbackTitle',
    description: 'shell.tsSecondaryDrawer.shareFeedbackForThisTool',
    descriptionKey: 'shell.drawer.feedbackDescTool',
    altDescriptionKey: 'shell.drawer.feedbackDescApp',
    icon: 'message-square',
    actionType: 'feedback',
  },
  {
    id: 'get-help',
    label: 'shell.drawer.getHelpTitle',
    labelKey: 'shell.drawer.getHelpTitle',
    description: 'shell.drawer.getHelpDesc',
    descriptionKey: 'shell.drawer.getHelpDesc',
    icon: 'circle-question-mark',
    actionType: 'panel',
    panel: 'help',
  },
  {
    id: 'all-tools',
    label: 'shell.drawer.allToolsTitle',
    labelKey: 'shell.drawer.allToolsTitle',
    description: 'shell.drawer.allToolsDesc',
    descriptionKey: 'shell.drawer.allToolsDesc',
    icon: 'grid-3x3',
    actionType: 'link',
    useToolsHomeHref: true,
  },
];
