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
    label: 'Saved tools',
    labelKey: 'shell.drawer.savedToolsTitle',
    description: 'Bookmarked tools saved on this device',
    descriptionKey: 'shell.drawer.savedToolsDesc',
    icon: 'bookmark',
    actionType: 'panel',
    panel: 'saved',
  },
  {
    id: 'share',
    label: 'Share',
    labelKey: 'shell.drawer.shareTitle',
    description: 'Copy link, QR code, or share page',
    descriptionKey: 'shell.drawer.shareDesc',
    icon: 'link',
    actionType: 'panel',
    panel: 'share',
  },
  {
    id: 'languages',
    label: 'Languages',
    labelKey: 'shell.drawer.languagesTitle',
    description: 'Switch language across this page',
    descriptionKey: 'shell.drawer.languagesDesc',
    icon: 'languages',
    actionType: 'panel',
    panel: 'languages',
  },
  {
    id: 'feedback',
    label: 'Feedback',
    labelKey: 'shell.drawer.feedbackTitle',
    description: 'Share feedback for this tool',
    descriptionKey: 'shell.drawer.feedbackDescTool',
    altDescriptionKey: 'shell.drawer.feedbackDescApp',
    icon: 'message-square',
    actionType: 'feedback',
  },
  {
    id: 'get-help',
    label: 'Get help',
    labelKey: 'shell.drawer.getHelpTitle',
    description: 'Keyboard shortcuts, privacy & support',
    descriptionKey: 'shell.drawer.getHelpDesc',
    icon: 'circle-question-mark',
    actionType: 'panel',
    panel: 'help',
  },
  {
    id: 'all-tools',
    label: 'All tools',
    labelKey: 'shell.drawer.allToolsTitle',
    description: 'Browse the full Acklet directory',
    descriptionKey: 'shell.drawer.allToolsDesc',
    icon: 'grid-3x3',
    actionType: 'link',
    useToolsHomeHref: true,
  },
];
