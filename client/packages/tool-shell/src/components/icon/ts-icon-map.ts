// packages/tool-shell/src/components/icon/ts-icon-map.ts
import { Type } from '@angular/core';
import { CLOUD_BRAND_ICONS } from './cloud-brand-icons';
import {
  LucideCopy,
  LucideClipboard,
  LucideSearch,
  LucideSun,
  LucideMoon,
  LucideMenu,
  LucideX,
  LucideChevronRight,
  LucideChevronLeft,
  LucideChevronDown,
  LucideChevronUp,
  LucidePanelLeftClose,
  LucidePanelLeftOpen,
  LucidePanelRightClose,
  LucidePanelRightOpen,
  LucideArrowLeft,
  LucideArrowRight,
  LucideArrowUp,
  LucideArrowDown,
  LucideArrowUpRight,
  LucideExternalLink,
  LucideInfo,
  LucideCircleHelp,
  LucideCommand,
  LucideSend,
  LucideBell,
  LucideBellOff,
  LucideVolume1,
  LucideVolume2,
  LucideVolumeX,
  LucideDownload,
  LucideUpload,
  LucideUploadCloud,
  LucideDownloadCloud,
  LucidePause,
  LucidePlay,
  LucidePower,
  LucidePowerOff,
  LucideCopyPlus,
  LucideFile,
  LucideFileText,
  LucideFilePlus,
  LucideFileCode,
  LucideImage,
  LucideImagePlus,
  LucideFolder,
  LucideFolderOpen,
  LucideHistory,
  LucideSettings,
  LucideSettings2,
  LucideTrash2,
  LucideCheck,
  LucideCheckCircle,
  LucideLock,
  LucideKey,
  LucideShield,
  LucideShieldCheck,
  LucideZap,
  LucideZapOff,
  LucideQrCode,
  LucidePlus,
  LucideMinus,
  LucideEye,
  LucideEyeOff,
  LucideInbox,
  LucideLink,
  LucideFlag,
  LucideArchive,
  LucideFolderArchive,
  LucideCircleAlert,
  LucideLayers,
  LucideCpu,
  LucideTerminal,
  LucideCode,
  LucideDatabase,
  LucideBoxes,
  LucideSparkles,
  LucideLoader,
  LucideHardDrive,
  LucideSliders,
  LucideCompass,
  LucideBookmark,
  LucideStar,
  LucideHome,
  LucideBraces,
  LucideKeyRound,
  LucideFingerprint,
  LucideBinary,
  LucideGrid,
  LucideWrench,
  LucideClock,
  LucideMaximize2,
  LucideMove,
  LucideLogIn,
  LucideRefreshCw,
  LucideSave,
  LucideFilter,
  LucideLayoutGrid,
  LucideList,
  LucideSlidersHorizontal,
  LucideScanQrCode,
  LucideFolderUp,
  LucideCheckCheck,
  LucideTable,
  LucideVideo,
  LucideMusic,
  LucidePencil,
  LucidePresentation,
  LucideClipboardPaste,
  LucideSearchX,
  LucideBold,
  LucideItalic,
  LucideUnderline,
  LucidePalette,
  LucideSticker,
  LucideAlignLeft,
  LucideAlignCenter,
  LucideAlignRight,
  LucideEllipsis,
  LucideEllipsisVertical,
  LucideHeading,
  LucideHeading1,
  LucideHeading2,
  LucideHeading3,
  LucideStrikethrough,
  LucideRemoveFormatting,
  LucideListOrdered,
  LucideQuote,
  LucideSquareTerminal,
  LucideImages,
  LucideTextWrap,
  LucideGlobe,
  LucideGripVertical,
  LucideType,
  LucideMail,
  LucidePhone,
  LucideMessageSquare,
  LucideWifi,
  LucideMapPin,
  LucideCalendar,
  LucideUser,
  LucideShare2,
  LucideSmartphone,
  LucideWallet,
  LucideHeart,
  LucideFrame,
  LucideArrowLeftRight,
  LucideActivity,
  LucideCrosshair,
  LucideAward,
  LucideBadge,
  LucideTarget,
  LucideGalleryVerticalEnd,
  LucideUnlink,
  LucideMapPinned,
  LucideLocateFixed,
  LucideLink2Off,
  LucideScanEye,
  LucideSquarePen,
  LucideArrowUpDown,
  LucideBarChart2,
  LucideChevronsUpDown,
  LucideColumns,
  LucideCornerUpLeft,
  LucideFileCode2,
  LucideFileInput,
  LucideFileJson,
  LucideFolderTree,
  LucideGitCompare,
  LucideMinimize2,
  LucideNetwork,
  LucideRepeat,
  LucidePipette,
  LucideUnlock,
  LucideSquare,
  LucideRotateCcw,
  LucideRotateCw,
  LucideRuler,
  LucideSearchCode,
  LucideShieldAlert,
  LucideWand2,
  LucideScissors,
  LucideMerge,
  LucideZoomIn,
  LucideZoomOut,
  LucideBarcode,
  LucideScanBarcode,
  LucidePrinter,
  LucideFlipHorizontal,
  LucideFlipVertical,
  LucideCrop,
  LucideCamera,
  LucideCameraOff,
  LucideMic,
  LucideMicOff,
  LucideHeadphones,
  LucideGauge,
  LucideScreenShare,
  LucideMonitor,
  LucideRadio,
  LucideEraser,
  LucideBrush,
  LucidePaintbrush,
  LucideUndo,
  LucideRedo,
  LucideHand,
  LucideMonitorSmartphone,
  LucideFileBraces,
  LucideCodeXml,
  LucideFileSliders,
  LucideFileSpreadsheet,
  LucideEarth,
  LucideLandPlot,
  LucideThumbsUp,
  LucideThumbsDown,
  LucideBroomSparkles,
  LucideMousePointer2,
  LucideCircle,
  LucideSignature,
  LucideBlend,
  LucideSmilePlus,
  LucideLoaderCircle,
  LucideArrowUpToLine,
  LucideArrowDownToLine,
  LucideGrid2x2,
  LucideGrid3x3,
  LucidePaintBucket,
  LucideFileVideo,
  LucidePenTool,
  LucideAudioWaveform,
  LucideSmile,
  LucideListVideo,
  LucideFilm,
  LucideRewind,
  LucideFastForward,
  LucideArrowRightLeft,
} from '@lucide/angular';
import { FORMAT_ICONS_DATA } from '../icons/format-icons.data';

import {
  CopyIcon,
  ClipboardIcon,
  SearchIcon,
  SunIcon,
  CloudMoonIcon,
  XIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  SendIcon,
  DownloadIcon,
  UploadIcon,
  HardDriveUploadIcon,
  FileCheckIcon,
  HistoryIcon,
  SettingsIcon,
  Trash2Icon,
  CheckIcon,
  CircleCheckIcon,
  ShieldCheckIcon,
  PlusIcon,
  MinusIcon,
  EyeOffIcon,
  ArchiveIcon,
  CircleAlertIcon,
  TerminalIcon,
  SparklesIcon,
  BookmarkIcon,
  StarIcon,
  KeyIcon,
  KeyRoundIcon,
  BinaryIcon
} from 'ng-animated-icons';

import copyLordiconJson from '../../assets/icons/lordicon/copy.json';

export const LucideLayoutGridCircles = {
  name: 'layout-grid-circles',
  size: 24,
  node: [
    ['circle', { cx: '6', cy: '6', r: '3', key: 'lgc1' }],
    ['circle', { cx: '18', cy: '6', r: '3', key: 'lgc2' }],
    ['circle', { cx: '6', cy: '18', r: '3', key: 'lgc3' }],
    ['circle', { cx: '18', cy: '18', r: '3', key: 'lgc4' }],
  ],
};

export const LucideOpacity = {
  name: 'opacity',
  size: 24,
  node: [
    ['path', { d: 'M6 3h.01', key: 'op1' }],
    ['path', { d: 'M12 3h.01', key: 'op2' }],
    ['path', { d: 'M18 3h.01', key: 'op3' }],
    ['path', { d: 'M3 6h.01', key: 'op4' }],
    ['path', { d: 'M9 6h.01', key: 'op5' }],
    ['path', { d: 'M15 6h.01', key: 'op6' }],
    ['path', { d: 'M6 9h.01', key: 'op7' }],
    ['path', { d: 'M12 9h.01', key: 'op8' }],
    ['path', { d: 'M3 12h.01', key: 'op9' }],
    ['path', { d: 'M9 12h.01', key: 'op10' }],
    ['path', { d: 'M6 15h.01', key: 'op11' }],
    ['path', { d: 'M3 18h.01', key: 'op12' }],
    ['path', { d: 'M21 5v14a2 2 0 0 1-2 2H5', key: 'op13' }],
  ],
};

export interface IconDefinition {
  lordicon?: any;             // Local lordicon JSON asset or path
  animated?: Type<any>;       // ng-animated-icons component
  lucide?: any;               // Lucide fallback component
  customSrc?: string;         // Custom image or SVG data URI / URL
  preserveColor?: boolean;    // Keep full brand colors in dark theme instead of monochrome invert
  svgPaths?: {                // Inline SVG paths colored cleanly via currentColor
    viewBox: string;
    paths: string[];
  };
  category?: string;
  notes?: string;
}

/**
 * Micro hover motion classes for Lucide static fallback icons:
 * send = translate 2px up-right, receive/download = translate 2px down,
 * history = rotate -20deg, settings = rotate 45deg, copy/file/clipboard = scale 1.06,
 * star = scale 1.12 + rotate 8deg, search = scale 1.06, arrow-open = translate 2px right,
 * theme toggle = rotate 15deg.
 */
export const LUCIDE_MOTION_MAP: Record<string, string> = {
  send: 'motion-translate-up-right',
  receive: 'motion-translate-down',
  download: 'motion-translate-down',
  history: 'motion-rotate-neg20',
  clock: 'motion-rotate-neg20',
  settings: 'motion-rotate-45',
  'settings-2': 'motion-rotate-45',
  copy: 'motion-scale-up',
  archive: 'motion-scale-up',
  'folder-archive': 'motion-scale-up',
  'file-archive': 'motion-scale-up',
  zip: 'motion-scale-up',
  file: 'motion-scale-up',
  'file-text': 'motion-scale-up',
  'file-code': 'motion-scale-up',
  'file-spreadsheet': 'motion-scale-up',
  'file-braces': 'motion-scale-up',
  'code-xml': 'motion-scale-up',
  'file-sliders': 'motion-scale-up',
  json: 'motion-scale-up',
  html: 'motion-scale-up',
  yaml: 'motion-scale-up',
  clipboard: 'motion-scale-up',
  star: 'motion-star-pop',
  search: 'motion-scale-up',
  'arrow-up': 'motion-translate-up',
  'arrow-up-right': 'motion-translate-right',
  'arrow-right': 'motion-translate-right',
  sun: 'motion-rotate-15',
  moon: 'motion-rotate-15',
  zap: 'motion-scale-up',
  'zap-off': 'motion-scale-up',
  barcode: 'motion-scale-up',
  'scan-barcode': 'motion-scale-up',
  link: 'motion-rotate-15',
  urlshortener: 'motion-rotate-15',
  chain: 'motion-rotate-15',
  'temp-email': 'motion-scale-up',
  'temp-mail': 'motion-scale-up',
  'image-converter': 'motion-scale-up',
  'img-converter': 'motion-scale-up',
  'image-compressor': 'motion-scale-up',
  'img-compressor': 'motion-scale-up',
  'imagecompressor': 'motion-scale-up',
  'file-converter': 'motion-rotate-15',
  converter: 'motion-rotate-15',
  loader: 'motion-rotate-45',
  crosshair: 'motion-scale-up',
  select: 'motion-scale-up',
  mail: 'motion-scale-up',
  inbox: 'motion-scale-up'
};

/**
 * Single source of truth for semantic tool icon mappings.
 * Priority: Lordicon (>= 20px) > ng-animated-icons > Lucide (static with CSS motion)
 */
export const TS_ICON_MAP: Record<string, IconDefinition> = {
  // Navigation & General
  copy: {
    lordicon: copyLordiconJson,
    animated: CopyIcon,
    lucide: LucideCopy,
    notes: 'Used in clipboard snippets, code blocks, share code'
  },
  clipboard: {
    animated: ClipboardIcon,
    lucide: LucideClipboard,
    notes: 'Used in Online Clipboard tool identity'
  },
  search: {
    animated: SearchIcon,
    lucide: LucideSearch,
    notes: 'Used in header search and tools search'
  },
  sun: {
    animated: SunIcon,
    lucide: LucideSun,
    notes: 'Theme toggle light mode'
  },
  moon: {
    animated: CloudMoonIcon,
    lucide: LucideMoon,
    notes: 'Theme toggle dark mode'
  },
  menu: {
    lucide: LucideMenu,
    notes: 'Mobile menu toggle'
  },
  x: {
    animated: XIcon,
    lucide: LucideX,
    notes: 'Close drawer and modal button'
  },
  close: {
    animated: XIcon,
    lucide: LucideX,
    notes: 'Close alias'
  },
  'chevron-right': {
    animated: ChevronRightIcon,
    lucide: LucideChevronRight,
    notes: 'Navigation breadcrumbs, accordions'
  },
  'chevron-left': {
    animated: ChevronLeftIcon,
    lucide: LucideChevronLeft,
    notes: 'Pagination, navigation back'
  },
  'chevron-down': {
    animated: ChevronDownIcon,
    lucide: LucideChevronDown,
    notes: 'Dropdowns and FAQ accordion'
  },
  'chevron-up': {
    animated: ChevronUpIcon,
    lucide: LucideChevronUp,
    notes: 'Accordion collapses'
  },
  'panel-left-close': {
    animated: PanelLeftCloseIcon,
    lucide: LucidePanelLeftClose,
    notes: 'Sidebar collapse'
  },
  'panel-left-open': {
    animated: PanelLeftOpenIcon,
    lucide: LucidePanelLeftOpen,
    notes: 'Sidebar expand'
  },
  'panel-right-close': {
    animated: PanelRightCloseIcon,
    lucide: LucidePanelRightClose
  },
  'panel-right-open': {
    animated: PanelRightOpenIcon,
    lucide: LucidePanelRightOpen
  },
  'arrow-left': {
    animated: ArrowLeftIcon,
    lucide: LucideArrowLeft
  },
  'arrow-right': {
    animated: ArrowRightIcon,
    lucide: LucideArrowRight
  },
  'arrow-up': {
    lucide: LucideArrowUp
  },
  'arrow-up-right': {
    lucide: LucideArrowUpRight
  },
  'external-link': {
    lucide: LucideExternalLink
  },
  info: {
    lucide: LucideInfo
  },
  home: {
    lucide: LucideHome
  },
  'help-circle': {
    lucide: LucideCircleHelp
  },
  command: {
    lucide: LucideCommand
  },
  plus: {
    animated: PlusIcon,
    lucide: LucidePlus
  },
  minus: {
    animated: MinusIcon,
    lucide: LucideMinus
  },
  eye: {
    lucide: LucideEye
  },
  'eye-off': {
    animated: EyeOffIcon,
    lucide: LucideEyeOff
  },
  link: {
    lucide: LucideLink,
    notes: 'URL Shortener tool identity and link indicators'
  },
  urlshortener: {
    lucide: LucideLink,
    notes: 'URL Shortener identity alias'
  },
  chain: {
    lucide: LucideLink,
    notes: 'Chain icon alias'
  },
  flag: {
    lucide: LucideFlag
  },
  archive: {
    lucide: LucideFolderArchive
  },
  'folder-archive': {
    lucide: LucideFolderArchive
  },
  'file-archive': {
    lucide: LucideFolderArchive
  },
  zip: {
    lucide: LucideFolderArchive
  },
  alert: {
    animated: CircleAlertIcon,
    lucide: LucideCircleAlert
  },
  'circle-alert': {
    animated: CircleAlertIcon,
    lucide: LucideCircleAlert
  },

  // Tools & Operations
  bell: {
    lucide: LucideBell
  },
  'bell-off': {
    lucide: LucideBellOff
  },
  'volume-2': {
    lucide: LucideVolume2
  },
  'volume-1': {
    lucide: LucideVolume1
  },
  'volume-x': {
    lucide: LucideVolumeX
  },
  send: {
    animated: SendIcon,
    lucide: LucideSend
  },
  download: {
    animated: DownloadIcon,
    lucide: LucideDownload
  },
  upload: {
    animated: UploadIcon,
    lucide: LucideUpload
  },
  'upload-cloud': {
    animated: HardDriveUploadIcon,
    lucide: LucideUploadCloud
  },
  file: {
    lucide: LucideFile
  },
  'file-text': {
    lucide: LucideFileText
  },
  'file-code': {
    lucide: LucideFileCode
  },
  'file-spreadsheet': {
    lucide: LucideFileSpreadsheet
  },
  'file-braces': {
    lucide: LucideFileBraces
  },
  'code-xml': {
    lucide: LucideCodeXml
  },
  'file-sliders': {
    lucide: LucideFileSliders
  },
  json: {
    lucide: LucideFileBraces
  },
  html: {
    lucide: LucideCodeXml
  },
  yaml: {
    lucide: LucideFileSliders
  },
  yml: {
    lucide: LucideFileSliders
  },
  doc: {
    customSrc: FORMAT_ICONS_DATA.word,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 20.5 4 C 15.823343 4 12 7.823343 12 12.5 L 12 22.5 A 1.50015 1.50015 0 0 0 12.080078 23 L 8.5 23 C 6.5850452 23 5 24.585045 5 26.5 L 5 41.5 C 5 43.414955 6.5850452 45 8.5 45 L 23.5 45 C 24.878084 45 26.075939 44.173965 26.644531 43 L 38.5 43 C 41.519774 43 44 40.519774 44 37.5 L 44 25.5 L 44 23.5 L 44 13.5 L 44 11.5 L 44 9.5 C 44 6.4802259 41.519774 4 38.5 4 L 20.5 4 z M 20.5 7 L 38.5 7 C 39.898226 7 41 8.1017741 41 9.5 L 41 11.5 L 41 13.5 C 41 14.898226 39.898226 16 38.5 16 L 20.5 16 C 18.365815 16 16.455107 16.815879 15 18.140625 L 15 12.5 C 15 9.444657 17.444657 7 20.5 7 z M 41 18.386719 L 41 23.5 L 41 25.5 C 41 26.898226 39.898226 28 38.5 28 L 27 28 L 27 26.5 C 27 24.585045 25.414955 23 23.5 23 L 15.300781 23 C 15.959156 20.700125 17.978007 19 20.5 19 L 38.5 19 C 39.399198 19 40.247721 18.775308 41 18.386719 z M 8.5 26 L 13.253906 26 A 1.50015 1.50015 0 0 0 13.740234 26 L 23.5 26 C 23.795045 26 24 26.204955 24 26.5 L 24 29.253906 A 1.50015 1.50015 0 0 0 24 29.740234 L 24 41.253906 A 1.50015 1.50015 0 0 0 23.982422 41.591797 C 23.942591 41.83407 23.761659 42 23.5 42 L 8.5 42 C 8.2049548 42 8 41.795045 8 41.5 L 8 26.5 C 8 26.204955 8.2049548 26 8.5 26 z M 12.025391 28.478516 A 1.50015 1.50015 0 0 0 10.519531 30.246094 L 11.853516 38.246094 A 1.50015 1.50015 0 0 0 14.554688 38.869141 L 16 36.839844 L 17.445312 38.869141 A 1.50015 1.50015 0 0 0 20.146484 38.246094 L 21.480469 30.246094 A 1.5007834 1.5007834 0 1 0 18.519531 29.753906 L 17.783203 34.171875 L 17.222656 33.382812 A 1.50015 1.50015 0 0 0 14.777344 33.382812 L 14.216797 34.171875 L 13.480469 29.753906 A 1.50015 1.50015 0 0 0 12.025391 28.478516 z M 41 30.386719 L 41 37.5 C 41 38.898226 39.898226 40 38.5 40 L 27 40 L 27 31 L 38.5 31 C 39.399198 31 40.247721 30.775308 41 30.386719 z"
      ]
    },
    lucide: LucideFileText
  },
  docs: {
    customSrc: FORMAT_ICONS_DATA.word,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 20.5 4 C 15.823343 4 12 7.823343 12 12.5 L 12 22.5 A 1.50015 1.50015 0 0 0 12.080078 23 L 8.5 23 C 6.5850452 23 5 24.585045 5 26.5 L 5 41.5 C 5 43.414955 6.5850452 45 8.5 45 L 23.5 45 C 24.878084 45 26.075939 44.173965 26.644531 43 L 38.5 43 C 41.519774 43 44 40.519774 44 37.5 L 44 25.5 L 44 23.5 L 44 13.5 L 44 11.5 L 44 9.5 C 44 6.4802259 41.519774 4 38.5 4 L 20.5 4 z M 20.5 7 L 38.5 7 C 39.898226 7 41 8.1017741 41 9.5 L 41 11.5 L 41 13.5 C 41 14.898226 39.898226 16 38.5 16 L 20.5 16 C 18.365815 16 16.455107 16.815879 15 18.140625 L 15 12.5 C 15 9.444657 17.444657 7 20.5 7 z M 41 18.386719 L 41 23.5 L 41 25.5 C 41 26.898226 39.898226 28 38.5 28 L 27 28 L 27 26.5 C 27 24.585045 25.414955 23 23.5 23 L 15.300781 23 C 15.959156 20.700125 17.978007 19 20.5 19 L 38.5 19 C 39.399198 19 40.247721 18.775308 41 18.386719 z M 8.5 26 L 13.253906 26 A 1.50015 1.50015 0 0 0 13.740234 26 L 23.5 26 C 23.795045 26 24 26.204955 24 26.5 L 24 29.253906 A 1.50015 1.50015 0 0 0 24 29.740234 L 24 41.253906 A 1.50015 1.50015 0 0 0 23.982422 41.591797 C 23.942591 41.83407 23.761659 42 23.5 42 L 8.5 42 C 8.2049548 42 8 41.795045 8 41.5 L 8 26.5 C 8 26.204955 8.2049548 26 8.5 26 z M 12.025391 28.478516 A 1.50015 1.50015 0 0 0 10.519531 30.246094 L 11.853516 38.246094 A 1.50015 1.50015 0 0 0 14.554688 38.869141 L 16 36.839844 L 17.445312 38.869141 A 1.50015 1.50015 0 0 0 20.146484 38.246094 L 21.480469 30.246094 A 1.5007834 1.5007834 0 1 0 18.519531 29.753906 L 17.783203 34.171875 L 17.222656 33.382812 A 1.50015 1.50015 0 0 0 14.777344 33.382812 L 14.216797 34.171875 L 13.480469 29.753906 A 1.50015 1.50015 0 0 0 12.025391 28.478516 z M 41 30.386719 L 41 37.5 C 41 38.898226 39.898226 40 38.5 40 L 27 40 L 27 31 L 38.5 31 C 39.399198 31 40.247721 30.775308 41 30.386719 z"
      ]
    },
    lucide: LucideFileText
  },
  docx: {
    customSrc: FORMAT_ICONS_DATA.word,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 20.5 4 C 15.823343 4 12 7.823343 12 12.5 L 12 22.5 A 1.50015 1.50015 0 0 0 12.080078 23 L 8.5 23 C 6.5850452 23 5 24.585045 5 26.5 L 5 41.5 C 5 43.414955 6.5850452 45 8.5 45 L 23.5 45 C 24.878084 45 26.075939 44.173965 26.644531 43 L 38.5 43 C 41.519774 43 44 40.519774 44 37.5 L 44 25.5 L 44 23.5 L 44 13.5 L 44 11.5 L 44 9.5 C 44 6.4802259 41.519774 4 38.5 4 L 20.5 4 z M 20.5 7 L 38.5 7 C 39.898226 7 41 8.1017741 41 9.5 L 41 11.5 L 41 13.5 C 41 14.898226 39.898226 16 38.5 16 L 20.5 16 C 18.365815 16 16.455107 16.815879 15 18.140625 L 15 12.5 C 15 9.444657 17.444657 7 20.5 7 z M 41 18.386719 L 41 23.5 L 41 25.5 C 41 26.898226 39.898226 28 38.5 28 L 27 28 L 27 26.5 C 27 24.585045 25.414955 23 23.5 23 L 15.300781 23 C 15.959156 20.700125 17.978007 19 20.5 19 L 38.5 19 C 39.399198 19 40.247721 18.775308 41 18.386719 z M 8.5 26 L 13.253906 26 A 1.50015 1.50015 0 0 0 13.740234 26 L 23.5 26 C 23.795045 26 24 26.204955 24 26.5 L 24 29.253906 A 1.50015 1.50015 0 0 0 24 29.740234 L 24 41.253906 A 1.50015 1.50015 0 0 0 23.982422 41.591797 C 23.942591 41.83407 23.761659 42 23.5 42 L 8.5 42 C 8.2049548 42 8 41.795045 8 41.5 L 8 26.5 C 8 26.204955 8.2049548 26 8.5 26 z M 12.025391 28.478516 A 1.50015 1.50015 0 0 0 10.519531 30.246094 L 11.853516 38.246094 A 1.50015 1.50015 0 0 0 14.554688 38.869141 L 16 36.839844 L 17.445312 38.869141 A 1.50015 1.50015 0 0 0 20.146484 38.246094 L 21.480469 30.246094 A 1.5007834 1.5007834 0 1 0 18.519531 29.753906 L 17.783203 34.171875 L 17.222656 33.382812 A 1.50015 1.50015 0 0 0 14.777344 33.382812 L 14.216797 34.171875 L 13.480469 29.753906 A 1.50015 1.50015 0 0 0 12.025391 28.478516 z M 41 30.386719 L 41 37.5 C 41 38.898226 39.898226 40 38.5 40 L 27 40 L 27 31 L 38.5 31 C 39.399198 31 40.247721 30.775308 41 30.386719 z"
      ]
    },
    lucide: LucideFileText
  },
  pdf: {
    customSrc: FORMAT_ICONS_DATA.pdf,
    svgPaths: {
      viewBox: "0 0 24 24",
      paths: [
        "M 13.984375 1.9863281 A 1.0001 1.0001 0 0 0 13.839844 2 L 6.5 2 C 5.1309372 2 4 3.1309372 4 4.5 L 4 11 A 1.0001 1.0001 0 1 0 6 11 L 6 4.5 C 6 4.2130628 6.2130628 4 6.5 4 L 13 4 L 13 8 A 1.0001 1.0001 0 0 0 14 9 L 18 9 L 18 11 A 1.0001 1.0001 0 1 0 20 11 L 20 8.1679688 A 1.0001 1.0001 0 0 0 19.623047 7.2070312 A 1.0001 1.0001 0 0 0 19.617188 7.203125 L 14.791016 2.3769531 A 1.0001 1.0001 0 0 0 13.984375 1.9863281 z M 15 5.4140625 L 16.585938 7 L 15 7 L 15 5.4140625 z M 4 14 A 1.0001 1.0001 0 0 0 3 15 L 3 21 A 1.0001 1.0001 0 1 0 5 21 L 5 20.162109 L 6.0683594 20.162109 C 7.6577723 20.162109 9.0117188 18.89554 9.0117188 17.304688 L 9.0117188 16.857422 C 9.0117188 15.26677 7.6576688 14 6.0683594 14 L 4 14 z M 11.033203 14.015625 A 1.0001 1.0001 0 0 0 10.033203 15.015625 L 10.033203 20.984375 A 1.0001 1.0001 0 0 0 11.033203 21.984375 L 12.960938 21.984375 C 14.72027 21.984375 16.167969 20.538074 16.167969 18.779297 L 16.167969 17.222656 C 16.167969 15.463323 14.72027 14.015625 12.960938 14.015625 L 11.033203 14.015625 z M 18.09375 14.015625 A 1.0001 1.0001 0 0 0 17.09375 15.015625 L 17.09375 20.984375 A 1.0001 1.0001 0 1 0 19.09375 20.984375 L 19.09375 18.769531 L 20.388672 18.769531 A 1.0001 1.0001 0 1 0 20.388672 16.769531 L 19.09375 16.769531 L 19.09375 16.015625 L 21.306641 16.015625 A 1.0001 1.0001 0 1 0 21.306641 14.015625 L 18.09375 14.015625 z M 5 16 L 6.0683594 16 C 6.62505 16 7.0117188 16.396074 7.0117188 16.857422 L 7.0117188 17.304688 C 7.0117188 17.763834 6.6229464 18.162109 6.0683594 18.162109 L 5 18.162109 L 5 16 z M 12.033203 16.015625 L 12.960938 16.015625 C 13.639603 16.015625 14.167969 16.54399 14.167969 17.222656 L 14.167969 18.779297 C 14.167969 19.45652 13.639603 19.984375 12.960938 19.984375 L 12.033203 19.984375 L 12.033203 16.015625 z"
      ]
    },
    lucide: LucideFileText
  },
  txt: {
    customSrc: FORMAT_ICONS_DATA.txt,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 12.5 4 C 10.032499 4 8 6.0324991 8 8.5 L 8 22.050781 C 6.8698775 22.287658 6 23.307501 6 24.5 L 6 35.5 C 6 36.692499 6.8698775 37.712342 8 37.949219 L 8 39.5 C 8 41.967501 10.032499 44 12.5 44 L 35.5 44 C 37.967501 44 40 41.967501 40 39.5 L 40 37.949219 C 41.130122 37.712342 42 36.692499 42 35.5 L 42 24.5 C 42 23.307501 41.130122 22.287658 40 22.050781 L 40 18.5 A 1.50015 1.50015 0 0 0 39.560547 17.439453 L 39.544922 17.423828 L 26.560547 4.4394531 A 1.50015 1.50015 0 0 0 25.5 4 L 12.5 4 z M 12.5 7 L 24 7 L 24 15.5 C 24 17.967501 26.032499 20 28.5 20 L 37 20 L 37 22 L 11 22 L 11 8.5 C 11 7.6535009 11.653501 7 12.5 7 z M 27 9.1210938 L 34.878906 17 L 28.5 17 C 27.653501 17 27 16.346499 27 15.5 L 27 9.1210938 z M 9 25 L 39 25 L 39 35 L 9 35 L 9 25 z M 15 26 C 14.448 26 14 26.448 14 27 C 14 27.552 14.448 28 15 28 L 16 28 L 16 33 C 16 33.552 16.448 34 17 34 C 17.552 34 18 33.552 18 33 L 18 28 L 19 28 C 19.552 28 20 27.552 20 27 C 20 26.448 19.552 26 19 26 L 15 26 z M 29 26 C 28.448 26 28 26.448 28 27 C 28 27.552 28.448 28 29 28 L 30 28 L 30 33 C 30 33.552 30.448 34 31 34 C 31.552 34 32 33.552 32 33 L 32 28 L 33 28 C 33.552 28 34 27.552 34 27 C 34 26.448 33.552 26 33 26 L 29 26 z M 21.8125 26.017578 C 21.684891 26.041906 21.560313 26.092922 21.445312 26.169922 C 20.985312 26.475922 20.860969 27.096641 21.167969 27.556641 L 22.798828 30.001953 L 21.167969 32.445312 C 20.860969 32.904313 20.985312 33.526031 21.445312 33.832031 C 21.616312 33.946031 21.807047 34.001953 21.998047 34.001953 C 22.321047 34.001953 22.640031 33.845641 22.832031 33.556641 L 24 31.802734 L 25.167969 33.554688 C 25.359969 33.843688 25.678953 34 26.001953 34 C 26.191953 34 26.383688 33.946031 26.554688 33.832031 C 27.014688 33.526031 27.139031 32.905313 26.832031 32.445312 L 25.201172 30.001953 L 26.832031 27.556641 C 27.139031 27.097641 27.014688 26.475922 26.554688 26.169922 C 26.092688 25.861922 25.473969 25.986312 25.167969 26.445312 L 24 28.197266 L 22.832031 26.445312 C 22.601781 26.101063 22.195328 25.944594 21.8125 26.017578 z M 11 38 L 37 38 L 37 39.5 C 37 40.346499 36.346499 41 35.5 41 L 12.5 41 C 11.653501 41 11 40.346499 11 39.5 L 11 38 z"
      ]
    },
    lucide: LucideFileText
  },
  csv: {
    customSrc: FORMAT_ICONS_DATA.csv,
    lucide: LucideTable
  },
  tsv: {
    customSrc: FORMAT_ICONS_DATA.csv,
    lucide: LucideTable
  },
  excel: {
    customSrc: FORMAT_ICONS_DATA.excel,
    lucide: LucideTable
  },
  xlsx: {
    customSrc: FORMAT_ICONS_DATA.excel,
    lucide: LucideTable
  },
  xls: {
    customSrc: FORMAT_ICONS_DATA.excel,
    lucide: LucideTable
  },
  powerpoint: {
    customSrc: FORMAT_ICONS_DATA.powerpoint,
    svgPaths: {
      viewBox: "0 0 50 50",
      paths: [
        "M 28.875 0 C 28.855469 0.0078125 28.832031 0.0195313 28.8125 0.03125 L 0.8125 5.34375 C 0.335938 5.433594 -0.0078125 5.855469 0 6.34375 L 0 43.65625 C -0.0078125 44.144531 0.335938 44.566406 0.8125 44.65625 L 28.8125 49.96875 C 29.101563 50.023438 29.402344 49.949219 29.632813 49.761719 C 29.859375 49.574219 29.996094 49.296875 30 49 L 30 44 L 47 44 C 48.09375 44 49 43.09375 49 42 L 49 8 C 49 6.90625 48.09375 6 47 6 L 30 6 L 30 1 C 30.003906 0.710938 29.878906 0.4375 29.664063 0.246094 C 29.449219 0.0546875 29.160156 -0.0351563 28.875 0 Z M 28 2.1875 L 28 6.6875 C 27.941406 6.882813 27.941406 7.085938 28 7.28125 L 28 42.8125 C 27.972656 42.945313 27.972656 43.085938 28 43.21875 L 28 47.8125 L 2 42.84375 L 2 7.15625 Z M 30 8 L 47 8 L 47 42 L 30 42 L 30 37 L 40 37 L 40 35 L 30 35 L 30 29.4375 C 30.921875 29.804688 31.949219 30 33 30 C 37.40625 30 41 26.40625 41 22 L 41 21 L 34 21 L 34 14 L 33 14 C 31.941406 14 30.929688 14.191406 30 14.5625 Z M 35 11 L 35 20 L 44 20 L 44 19 C 44 14.59375 40.40625 11 36 11 Z M 37 13.1875 C 39.492188 13.617188 41.382813 15.507813 41.8125 18 L 37 18 Z M 8.15625 15.65625 L 8.15625 34.375 L 12.375 34.375 L 12.375 27.9375 L 14.375 27.9375 C 16.636719 27.9375 18.460938 27.347656 19.8125 26.1875 C 21.164063 25.027344 21.84375 23.503906 21.84375 21.625 C 21.84375 17.648438 19.464844 15.65625 14.75 15.65625 Z M 32 16.25 L 32 23 L 38.8125 23 C 38.324219 25.828125 35.972656 28 33 28 C 31.953125 28 30.980469 27.71875 30.125 27.25 C 30.085938 27.226563 30.042969 27.207031 30 27.1875 L 30 16.8125 C 30.03125 16.792969 30.0625 16.773438 30.09375 16.75 C 30.660156 16.433594 31.339844 16.367188 32 16.25 Z M 12.375 18.90625 L 14.03125 18.90625 C 16.273438 18.90625 17.40625 19.859375 17.40625 21.78125 C 17.40625 23.746094 16.273438 24.71875 14.03125 24.71875 L 12.375 24.71875 Z"
      ]
    },
    lucide: LucidePresentation
  },
  pptx: {
    customSrc: FORMAT_ICONS_DATA.powerpoint,
    svgPaths: {
      viewBox: "0 0 50 50",
      paths: [
        "M 28.875 0 C 28.855469 0.0078125 28.832031 0.0195313 28.8125 0.03125 L 0.8125 5.34375 C 0.335938 5.433594 -0.0078125 5.855469 0 6.34375 L 0 43.65625 C -0.0078125 44.144531 0.335938 44.566406 0.8125 44.65625 L 28.8125 49.96875 C 29.101563 50.023438 29.402344 49.949219 29.632813 49.761719 C 29.859375 49.574219 29.996094 49.296875 30 49 L 30 44 L 47 44 C 48.09375 44 49 43.09375 49 42 L 49 8 C 49 6.90625 48.09375 6 47 6 L 30 6 L 30 1 C 30.003906 0.710938 29.878906 0.4375 29.664063 0.246094 C 29.449219 0.0546875 29.160156 -0.0351563 28.875 0 Z M 28 2.1875 L 28 6.6875 C 27.941406 6.882813 27.941406 7.085938 28 7.28125 L 28 42.8125 C 27.972656 42.945313 27.972656 43.085938 28 43.21875 L 28 47.8125 L 2 42.84375 L 2 7.15625 Z M 30 8 L 47 8 L 47 42 L 30 42 L 30 37 L 40 37 L 40 35 L 30 35 L 30 29.4375 C 30.921875 29.804688 31.949219 30 33 30 C 37.40625 30 41 26.40625 41 22 L 41 21 L 34 21 L 34 14 L 33 14 C 31.941406 14 30.929688 14.191406 30 14.5625 Z M 35 11 L 35 20 L 44 20 L 44 19 C 44 14.59375 40.40625 11 36 11 Z M 37 13.1875 C 39.492188 13.617188 41.382813 15.507813 41.8125 18 L 37 18 Z M 8.15625 15.65625 L 8.15625 34.375 L 12.375 34.375 L 12.375 27.9375 L 14.375 27.9375 C 16.636719 27.9375 18.460938 27.347656 19.8125 26.1875 C 21.164063 25.027344 21.84375 23.503906 21.84375 21.625 C 21.84375 17.648438 19.464844 15.65625 14.75 15.65625 Z M 32 16.25 L 32 23 L 38.8125 23 C 38.324219 25.828125 35.972656 28 33 28 C 31.953125 28 30.980469 27.71875 30.125 27.25 C 30.085938 27.226563 30.042969 27.207031 30 27.1875 L 30 16.8125 C 30.03125 16.792969 30.0625 16.773438 30.09375 16.75 C 30.660156 16.433594 31.339844 16.367188 32 16.25 Z M 12.375 18.90625 L 14.03125 18.90625 C 16.273438 18.90625 17.40625 19.859375 17.40625 21.78125 C 17.40625 23.746094 16.273438 24.71875 14.03125 24.71875 L 12.375 24.71875 Z"
      ]
    },
    lucide: LucidePresentation
  },
  ppt: {
    customSrc: FORMAT_ICONS_DATA.powerpoint,
    svgPaths: {
      viewBox: "0 0 50 50",
      paths: [
        "M 28.875 0 C 28.855469 0.0078125 28.832031 0.0195313 28.8125 0.03125 L 0.8125 5.34375 C 0.335938 5.433594 -0.0078125 5.855469 0 6.34375 L 0 43.65625 C -0.0078125 44.144531 0.335938 44.566406 0.8125 44.65625 L 28.8125 49.96875 C 29.101563 50.023438 29.402344 49.949219 29.632813 49.761719 C 29.859375 49.574219 29.996094 49.296875 30 49 L 30 44 L 47 44 C 48.09375 44 49 43.09375 49 42 L 49 8 C 49 6.90625 48.09375 6 47 6 L 30 6 L 30 1 C 30.003906 0.710938 29.878906 0.4375 29.664063 0.246094 C 29.449219 0.0546875 29.160156 -0.0351563 28.875 0 Z M 28 2.1875 L 28 6.6875 C 27.941406 6.882813 27.941406 7.085938 28 7.28125 L 28 42.8125 C 27.972656 42.945313 27.972656 43.085938 28 43.21875 L 28 47.8125 L 2 42.84375 L 2 7.15625 Z M 30 8 L 47 8 L 47 42 L 30 42 L 30 37 L 40 37 L 40 35 L 30 35 L 30 29.4375 C 30.921875 29.804688 31.949219 30 33 30 C 37.40625 30 41 26.40625 41 22 L 41 21 L 34 21 L 34 14 L 33 14 C 31.941406 14 30.929688 14.191406 30 14.5625 Z M 35 11 L 35 20 L 44 20 L 44 19 C 44 14.59375 40.40625 11 36 11 Z M 37 13.1875 C 39.492188 13.617188 41.382813 15.507813 41.8125 18 L 37 18 Z M 8.15625 15.65625 L 8.15625 34.375 L 12.375 34.375 L 12.375 27.9375 L 14.375 27.9375 C 16.636719 27.9375 18.460938 27.347656 19.8125 26.1875 C 21.164063 25.027344 21.84375 23.503906 21.84375 21.625 C 21.84375 17.648438 19.464844 15.65625 14.75 15.65625 Z M 32 16.25 L 32 23 L 38.8125 23 C 38.324219 25.828125 35.972656 28 33 28 C 31.953125 28 30.980469 27.71875 30.125 27.25 C 30.085938 27.226563 30.042969 27.207031 30 27.1875 L 30 16.8125 C 30.03125 16.792969 30.0625 16.773438 30.09375 16.75 C 30.660156 16.433594 31.339844 16.367188 32 16.25 Z M 12.375 18.90625 L 14.03125 18.90625 C 16.273438 18.90625 17.40625 19.859375 17.40625 21.78125 C 17.40625 23.746094 16.273438 24.71875 14.03125 24.71875 L 12.375 24.71875 Z"
      ]
    },
    lucide: LucidePresentation
  },
  markdown: {
    customSrc: FORMAT_ICONS_DATA.markdown,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 7.5 10 C 4.4802259 10 2 12.480226 2 15.5 L 2 32.5 C 2 35.519774 4.4802259 38 7.5 38 L 40.5 38 C 43.519774 38 46 35.519774 46 32.5 L 46 15.5 C 46 12.480226 43.519774 10 40.5 10 L 7.5 10 z M 7.5 13 L 40.5 13 C 41.898226 13 43 14.101774 43 15.5 L 43 32.5 C 43 33.898226 41.898226 35 40.5 35 L 7.5 35 C 6.1017741 35 5 33.898226 5 32.5 L 5 15.5 C 5 14.101774 6.1017741 13 7.5 13 z M 11.667969 17 C 10.193969 17 9 18.193969 9 19.667969 L 9 29 C 9 30.105 9.895 31 11 31 C 12.105 31 13 30.105 13 29 L 13 21.714844 L 15.564453 25.1875 C 16.361453 26.2675 17.975344 26.271312 18.777344 25.195312 L 21 22.214844 L 21 29 C 21 30.105 21.895 31 23 31 C 24.105 31 25 30.105 25 29 L 25 19.667969 C 25 18.193969 23.806031 17 22.332031 17 C 21.438031 17 20.603375 17.447359 20.109375 18.193359 L 17.167969 22.847656 L 13.898438 18.105469 C 13.396437 17.411469 12.592328 17 11.736328 17 L 11.667969 17 z M 34 17 C 32.895 17 32 17.895 32 19 L 32 24 L 30.535156 24 C 29.232156 24 28.531906 25.528578 29.378906 26.517578 L 32.712891 30.408203 C 33.388891 31.197203 34.610109 31.197203 35.287109 30.408203 L 38.621094 26.517578 C 39.469094 25.528578 38.767844 24 37.464844 24 L 36 24 L 36 19 C 36 17.895 35.105 17 34 17 z"
      ]
    },
    lucide: LucideFileText
  },
  md: {
    customSrc: FORMAT_ICONS_DATA.markdown,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 7.5 10 C 4.4802259 10 2 12.480226 2 15.5 L 2 32.5 C 2 35.519774 4.4802259 38 7.5 38 L 40.5 38 C 43.519774 38 46 35.519774 46 32.5 L 46 15.5 C 46 12.480226 43.519774 10 40.5 10 L 7.5 10 z M 7.5 13 L 40.5 13 C 41.898226 13 43 14.101774 43 15.5 L 43 32.5 C 43 33.898226 41.898226 35 40.5 35 L 7.5 35 C 6.1017741 35 5 33.898226 5 32.5 L 5 15.5 C 5 14.101774 6.1017741 13 7.5 13 z M 11.667969 17 C 10.193969 17 9 18.193969 9 19.667969 L 9 29 C 9 30.105 9.895 31 11 31 C 12.105 31 13 30.105 13 29 L 13 21.714844 L 15.564453 25.1875 C 16.361453 26.2675 17.975344 26.271312 18.777344 25.195312 L 21 22.214844 L 21 29 C 21 30.105 21.895 31 23 31 C 24.105 31 25 30.105 25 29 L 25 19.667969 C 25 18.193969 23.806031 17 22.332031 17 C 21.438031 17 20.603375 17.447359 20.109375 18.193359 L 17.167969 22.847656 L 13.898438 18.105469 C 13.396437 17.411469 12.592328 17 11.736328 17 L 11.667969 17 z M 34 17 C 32.895 17 32 17.895 32 19 L 32 24 L 30.535156 24 C 29.232156 24 28.531906 25.528578 29.378906 26.517578 L 32.712891 30.408203 C 33.388891 31.197203 34.610109 31.197203 35.287109 30.408203 L 38.621094 26.517578 C 39.469094 25.528578 38.767844 24 37.464844 24 L 36 24 L 36 19 C 36 17.895 35.105 17 34 17 z"
      ]
    },
    lucide: LucideFileText
  },
  epub: {
    customSrc: (FORMAT_ICONS_DATA as any).epub,
    svgPaths: {
      viewBox: "0 0 50 50",
      paths: [
        "M 12 2 C 8.699219 2 6 4.699219 6 8 L 6 42.417969 C 6 45.59375 8.832031 48 12 48 L 44 48 L 44 46 L 12 46 C 9.839844 46 8 44.378906 8 42.417969 C 8 40.457031 9.800781 39 12 39 L 44 39 L 44 2 Z M 12 4 L 42 4 L 42 37 L 12 37 C 10.507813 37 9.09375 37.539063 8 38.417969 L 8 8 C 8 5.78125 9.78125 4 12 4 Z M 35.378906 14 C 34.484375 14 33.671875 14.085938 33.039063 14.230469 C 33.039063 14.230469 33.039063 25.875 33.039063 25.875 C 33.496094 25.945313 34.128906 26 35.011719 26 C 36.714844 26 37.878906 25.632813 38.5625 24.859375 C 39.109375 24.277344 39.425781 23.5 39.425781 22.515625 C 39.425781 21.09375 38.652344 19.964844 37.296875 19.59375 L 37.296875 19.542969 C 38.441406 19.050781 39.039063 18.046875 39.039063 16.9375 C 39.039063 16.09375 38.777344 15.335938 38.195313 14.828125 C 37.472656 14.175781 36.453125 14 35.378906 14 Z M 12 14.050781 L 12 26.050781 L 17 26.050781 L 17 24.394531 L 14 24.394531 L 14 20.589844 L 16.753906 20.589844 L 16.753906 19.003906 L 14 19.003906 L 14 15.707031 L 17 15.707031 L 17 14.050781 Z M 20 14.050781 C 19.167969 14.050781 18.605469 14.140625 18 14.28125 L 18 26.050781 L 20 26.050781 L 20 21.390625 C 20.175781 21.410156 20 21.40625 20.191406 21.40625 C 21.207031 21.40625 22.355469 21 23.066406 20.167969 C 23.617188 19.53125 23.953125 18.714844 23.953125 17.511719 C 23.953125 16.484375 23.632813 15.558594 22.996094 14.957031 C 22.285156 14.28125 21.257813 14.050781 20 14.050781 Z M 25 14.050781 L 25 21.636719 C 25 24.574219 26.140625 26.050781 28.480469 26.050781 C 30.6875 26.050781 32 24.609375 32 21.546875 L 32 14.050781 L 30 14.050781 L 30 21.863281 C 30 23.800781 29.375 24.398438 28.484375 24.398438 C 27.683594 24.398438 27 23.785156 27 21.863281 L 27 14.050781 Z M 35.574219 15.425781 C 36.734375 15.425781 37.191406 16.164063 37.191406 17.152344 C 37.191406 18.222656 36.417969 18.996094 35.449219 18.996094 L 35 18.996094 C 35.03125 19.183594 35 15.496094 35 15.496094 C 35.160156 15.445313 35.292969 15.425781 35.574219 15.425781 Z M 20.316406 15.59375 C 21.59375 15.59375 22.054688 16.535156 22.054688 17.652344 C 22.054688 19.015625 21.363281 19.863281 20.125 19.863281 C 19.929688 19.863281 20.140625 19.863281 20 19.828125 L 20 15.683594 C 20.160156 15.628906 20.050781 15.59375 20.316406 15.59375 Z M 35 20.40625 L 35.449219 20.40625 C 36.519531 20.40625 37.488281 21.109375 37.488281 22.5 C 37.488281 23.851563 36.644531 24.539063 35.5 24.539063 C 35.257813 24.539063 35.15625 24.519531 35 24.484375 Z"
      ]
    },
    lucide: LucideFileText
  },
  odp: {
    customSrc: FORMAT_ICONS_DATA.odp,
    lucide: LucidePresentation
  },
  ods: {
    customSrc: FORMAT_ICONS_DATA.ods,
    lucide: LucideTable
  },
  odt: {
    customSrc: FORMAT_ICONS_DATA.odt,
    svgPaths: {
      viewBox: "0 0 64 64",
      paths: [
        "M 14.419922 3 A 3.42 3.42 0 0 0 11 6.4199219 L 11 34 L 8 34 A 1 1 0 0 0 7 35 L 7 49 L 7 49.070312 A 1.08 1.08 0 0 0 7.3398438 49.75 L 7.3398438 49.800781 L 11 52.5 L 11 57.580078 A 3.42 3.42 0 0 0 14.419922 61 L 49.580078 61 A 3.42 3.42 0 0 0 53 57.580078 L 53 52.5 L 56.599609 49.800781 L 56.599609 49.75 A 1.08 1.08 0 0 0 56.939453 49.070312 L 56.939453 49 L 57 35 A 1 1 0 0 0 56 34 L 53 34 L 53 16 L 53 15.939453 A 1 1 0 0 0 53 15.730469 L 53 15.660156 A 1 1 0 0 0 52.820312 15.369141 L 41.820312 3.3691406 A 1 1 0 0 0 41.529297 3.1601562 L 41.470703 3.1601562 A 1 1 0 0 0 41.109375 3 L 14.419922 3 z M 14.419922 5 L 19 5 L 19 34 L 13 34 L 13 6.4199219 A 1.42 1.42 0 0 1 14.419922 5 z M 21 5 L 40 5 L 40 16 A 1 1 0 0 0 41 17 L 51 17 L 51 34 L 21 34 L 21 5 z M 42 6.5703125 L 49.730469 15 L 42 15 L 42 6.5703125 z M 9 36 L 55 36 L 55 48 L 9 48 L 9 36 z M 25.650391 37.179688 A 4.73 4.73 0 0 0 23.880859 37.480469 A 3.56 3.56 0 0 0 22.570312 38.369141 A 3.9 3.9 0 0 0 21.75 39.779297 A 5.55 5.55 0 0 0 21.470703 41.599609 A 5.75 5.75 0 0 0 21.740234 43.400391 A 3.92 3.92 0 0 0 22.550781 44.820312 A 3.58 3.58 0 0 0 23.880859 45.740234 A 5.23 5.23 0 0 0 27.480469 45.740234 A 3.53 3.53 0 0 0 28.800781 44.830078 A 3.92 3.92 0 0 0 29.609375 43.419922 A 5.74 5.74 0 0 0 29.880859 41.609375 A 5.25 5.25 0 0 0 29.390625 39.259766 A 3.51 3.51 0 0 0 27.939453 37.720703 A 4.59 4.59 0 0 0 25.650391 37.179688 z M 32.322266 37.302734 A 0.91 0.91 0 0 0 31.400391 38.390625 L 31.400391 44.689453 A 2.58 2.58 0 0 0 31.470703 45.369141 A 0.67 0.67 0 0 0 31.779297 45.769531 A 1.42 1.42 0 0 0 32.490234 45.910156 L 34.75 45.910156 A 6.71 6.71 0 0 0 35.810547 45.830078 A 3.42 3.42 0 0 0 36.689453 45.570312 A 3 3 0 0 0 37.449219 45.070312 A 3.57 3.57 0 0 0 38.169922 44.150391 A 4.18 4.18 0 0 0 38.589844 43 A 6.85 6.85 0 0 0 38.730469 41.599609 A 4.35 4.35 0 0 0 37.390625 38.109375 A 2.79 2.79 0 0 0 36.240234 37.490234 A 6.11 6.11 0 0 0 34.720703 37.330078 L 32.449219 37.330078 L 32.470703 37.320312 A 0.91 0.91 0 0 0 32.322266 37.302734 z M 40.21875 37.318359 A 1 1 0 0 0 39.660156 37.509766 A 0.66 0.66 0 0 0 39.429688 38.039062 A 0.67 0.67 0 0 0 39.650391 38.560547 A 1 1 0 0 0 40.310547 38.759766 L 42.210938 38.759766 L 42.210938 45 A 1.14 1.14 0 0 0 42.449219 45.800781 A 0.82 0.82 0 0 0 43.080078 46.060547 A 0.81 0.81 0 0 0 43.699219 45.800781 A 1.15 1.15 0 0 0 43.939453 45 L 43.939453 38.759766 L 45.839844 38.759766 A 1 1 0 0 0 46.509766 38.560547 A 0.66 0.66 0 0 0 46.730469 38.039062 A 0.67 0.67 0 0 0 46.509766 37.519531 A 1 1 0 0 0 45.839844 37.320312 L 40.310547 37.320312 A 1 1 0 0 0 40.21875 37.318359 z M 25.650391 38.609375 A 2.39 2.39 0 0 1 26.949219 38.970703 A 2.27 2.27 0 0 1 27.820312 39.970703 A 4 4 0 0 1 28.119141 41.599609 A 4 4 0 0 1 27.759766 43.449219 A 2.31 2.31 0 0 1 26.869141 44.449219 A 2.44 2.44 0 0 1 24.679688 44.589844 A 2.19 2.19 0 0 1 23.910156 44.009766 A 2.72 2.72 0 0 1 23.390625 43.009766 A 4.44 4.44 0 0 1 23.210938 41.689453 A 4.32 4.32 0 0 1 23.390625 40.380859 A 2.73 2.73 0 0 1 23.890625 39.380859 A 2.12 2.12 0 0 1 24.650391 38.810547 A 2.35 2.35 0 0 1 25.650391 38.609375 z M 33.119141 38.710938 L 34.310547 38.720703 A 4.67 4.67 0 0 1 35.669922 38.890625 A 1.71 1.71 0 0 1 36.619141 39.689453 A 3.75 3.75 0 0 1 37 41.589844 A 3.18 3.18 0 0 1 36.089844 44.160156 A 1.39 1.39 0 0 1 35.630859 44.419922 A 2.12 2.12 0 0 1 35.119141 44.539062 L 34.439453 44.539062 L 33.119141 44.539062 L 33.119141 38.710938 z M 19 44.300781 A 0.83 0.83 0 0 0 18.429688 44.550781 A 0.85 0.85 0 0 0 18.179688 45.169922 A 0.83 0.83 0 0 0 18.439453 45.830078 A 0.91 0.91 0 0 0 19.070312 46.060547 A 0.88 0.88 0 0 0 19.630859 45.830078 A 0.84 0.84 0 0 0 19.890625 45.179688 A 0.83 0.83 0 0 0 19.630859 44.560547 A 0.87 0.87 0 0 0 19 44.300781 z M 13 50 L 19 50 L 19 59 L 14.419922 59 A 1.42 1.42 0 0 1 13 57.580078 L 13 50 z M 21 50 L 51 50 L 51 57.580078 A 1.42 1.42 0 0 1 49.580078 59 L 21 59 L 21 50 z"
      ]
    },
    lucide: LucideFileText
  },
  rtf: {
    customSrc: FORMAT_ICONS_DATA.rtf,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 12.5 4 C 10.019 4 8 6.019 8 8.5 L 8 27.324219 L 11 18.826172 L 11 8.5 C 11 7.673 11.673 7 12.5 7 L 24 7 L 24 15.5 C 24 17.981 26.019 20 28.5 20 L 37 20 L 37 39.5 C 37 40.327 36.327 41 35.5 41 L 34 41 L 34 44 L 35.5 44 C 37.981 44 40 41.981 40 39.5 L 40 18.5 C 40 18.0855 39.832047 17.710828 39.560547 17.439453 L 26.560547 4.4394531 C 26.289047 4.1680781 25.914 4 25.5 4 L 12.5 4 z M 27 9.1210938 L 34.878906 17 L 28.5 17 C 27.673 17 27 16.327 27 15.5 L 27 9.1210938 z M 12.525391 23.980469 A 1.50015 1.50015 0 0 0 12.394531 23.984375 A 1.50015 1.50015 0 0 0 12.390625 23.984375 A 1.50015 1.50015 0 0 0 11.025391 25.171875 L 5.0859375 42 A 1.50015 1.50015 0 1 0 7.9140625 43 L 9.6777344 38 L 15.322266 38 L 17.085938 43 A 1.50015 1.50015 0 1 0 19.914062 42 L 13.96875 25.158203 A 1.50015 1.50015 0 0 0 12.710938 23.996094 A 1.50015 1.50015 0 0 0 12.613281 23.986328 A 1.50015 1.50015 0 0 0 12.544922 23.980469 A 1.50015 1.50015 0 0 0 12.525391 23.980469 z M 12.5 30.005859 L 14.261719 35 L 10.738281 35 L 12.5 30.005859 z M 26.277344 30.007812 C 24.144132 29.885666 22.603516 31.128906 22.603516 31.128906 A 1.5011809 1.5011809 0 1 0 24.396484 33.537109 C 24.396484 33.537109 25.304681 32.9561 26.105469 33.001953 C 26.595879 33.030094 27 33.475237 27 34.019531 L 27 35.238281 C 26.533638 35.085223 26.028386 35 25.5 35 C 24.125 35 22.903815 35.569633 22.128906 36.441406 C 21.353997 37.313179 21 38.416667 21 39.5 C 21 40.583333 21.353997 41.686821 22.128906 42.558594 C 22.903815 43.430367 24.125 44 25.5 44 C 26.541423 44 27.492588 43.672087 28.230469 43.134766 C 28.845275 43.666354 29.634593 44 30.5 44 A 1.50015 1.50015 0 1 0 30.5 41 C 30.204955 41 30 40.795045 30 40.5 L 30 34.019531 C 30 31.945825 28.400934 30.129672 26.277344 30.007812 z M 25.5 38 C 26.124999 38 26.403816 38.180367 26.628906 38.433594 C 26.853997 38.686821 27 39.083333 27 39.5 C 27 39.916667 26.853997 40.313179 26.628906 40.566406 C 26.403816 40.819633 26.124999 41 25.5 41 C 24.875001 41 24.596184 40.819633 24.371094 40.566406 C 24.146003 40.313179 24 39.916667 24 39.5 C 24 39.083333 24.146003 38.686821 24.371094 38.433594 C 24.596184 38.180367 24.875001 38 25.5 38 z"
      ]
    },
    lucide: LucideFileText
  },
  srt: {
    customSrc: FORMAT_ICONS_DATA.srt,
    svgPaths: {
      viewBox: "0 0 512 512",
      paths: [
        "M391,426H90.333C60.374,426,36,401.626,36,371.667V216c0-5.523,4.478-10,10-10s10,4.477,10,10v155.667 C56,390.598,71.401,406,90.333,406H391c8.272,0,15-6.729,15-15V271c0-8.271-6.728-15-15-15H126.001c-5.522,0-10-4.477-10-10 s4.478-10,10-10H391c19.299,0,35,15.701,35,35v120C426,410.299,410.299,426,391,426z",
        "M126,256H76c-22.056,0-40-17.944-40-40s17.944-40,40-40h50c5.523,0,10,4.477,10,10s-4.477,10-10,10H76 c-11.028,0-20,8.972-20,20s8.972,20,20,20h50c5.523,0,10,4.477,10,10S131.523,256,126,256z",
        "M436,496H156c-22.056,0-40-17.944-40-40v-40c0-5.523,4.478-10,10-10c5.523,0,10,4.477,10,10v40 c0,11.028,8.972,20,20,20h280c11.028,0,20-8.972,20-20V110.142L381.857,36H156c-11.028,0-20,8.972-20,20v189.999 c0,5.523-4.477,10-10,10c-5.522,0-10-4.477-10-10V56c0-22.056,17.944-40,40-40h230c2.652,0,5.195,1.054,7.071,2.929l80,80 c1.875,1.875,2.929,4.419,2.929,7.071v350C476,478.056,458.056,496,436,496z",
        "M456,116h-70c-5.522,0-10-4.477-10-10V36c0-5.523,4.478-10,10-10s10,4.477,10,10v60h60 c5.522,0,10,4.477,10,10S461.522,116,456,116z",
        "M256,106h-80c-5.523,0-10-4.477-10-10s4.477-10,10-10h80c5.522,0,10,4.477,10,10S261.522,106,256,106z",
        "M336,146H176c-5.523,0-10-4.477-10-10s4.477-10,10-10h160c5.522,0,10,4.477,10,10S341.522,146,336,146z",
        "M336,186H176c-5.523,0-10-4.477-10-10s4.477-10,10-10h160c5.522,0,10,4.477,10,10S341.522,186,336,186z",
        "M246,336h-40c-5.523,0-10-4.477-10-10v-40c0-5.523,4.477-10,10-10h40c16.542,0,30,13.458,30,30 S262.542,336,246,336z M216,316h30c5.514,0,10-4.486,10-10s-4.486-10-10-10h-30V316z",
        "M206,376c-5.523,0-10-4.477-10-10v-50c0-5.523,4.477-10,10-10s10,4.477,10,10v50 C216,371.523,211.523,376,206,376z",
        "M260.453,374.32l-60-40c-4.596-3.064-5.837-9.272-2.773-13.867c3.063-4.597,9.271-5.837,13.867-2.773 l60,40c4.596,3.064,5.837,9.272,2.773,13.867C271.248,376.157,265.035,377.375,260.453,374.32z",
        "M366,296h-60c-5.522,0-10-4.477-10-10s4.478-10,10-10h60c5.522,0,10,4.477,10,10S371.522,296,366,296z",
        "M336,376c-5.522,0-10-4.477-10-10v-80c0-5.523,4.478-10,10-10s10,4.477,10,10v80 C346,371.523,341.522,376,336,376z",
        "M136,376h-30c-5.522,0-10-4.477-10-10s4.478-10,10-10h30c5.514,0,10-4.486,10-10s-4.486-10-10-10h-10 c-16.542,0-30-13.458-30-30s13.458-30,30-30h30c5.523,0,10,4.477,10,10s-4.477,10-10,10h-30c-5.514,0-10,4.486-10,10 s4.486,10,10,10h10c16.542,0,30,13.458,30,30S152.542,376,136,376z"
      ]
    },
    lucide: LucideFileText
  },
  vcf: {
    customSrc: FORMAT_ICONS_DATA.vcf,
    lucide: LucideFileText
  },
  geojson: {
    lucide: LucideMapPin
  },
  'land-plot': {
    lucide: LucideLandPlot
  },
  gpx: {
    lucide: LucideLandPlot
  },
  earth: {
    lucide: LucideEarth
  },
  kml: {
    lucide: LucideEarth
  },
  ics: {
    lucide: LucideCalendar
  },
  vtt: {
    customSrc: FORMAT_ICONS_DATA.vtt,
    svgPaths: {
      viewBox: "0 0 64 64",
      paths: [
        "M 14.419922 3 A 3.42 3.42 0 0 0 11 6.4199219 L 11 34 L 8 34 A 1 1 0 0 0 7 35 L 7 49 L 7 49.070312 A 1.08 1.08 0 0 0 7.3398438 49.75 L 7.3398438 49.800781 L 11 52.5 L 11 57.580078 A 3.42 3.42 0 0 0 14.419922 61 L 49.580078 61 A 3.42 3.42 0 0 0 53 57.580078 L 53 52.5 L 56.599609 49.800781 L 56.599609 49.75 A 1.08 1.08 0 0 0 56.939453 49.070312 L 56.939453 49 L 57 35 A 1 1 0 0 0 56 34 L 53 34 L 53 16 L 53 15.939453 A 1 1 0 0 0 53 15.730469 L 53 15.660156 A 1 1 0 0 0 52.820312 15.369141 L 41.820312 3.3691406 A 1 1 0 0 0 41.529297 3.1601562 L 41.470703 3.1601562 A 1 1 0 0 0 41.109375 3 L 14.419922 3 z M 14.419922 5 L 19 5 L 19 34 L 13 34 L 13 6.4199219 A 1.42 1.42 0 0 1 14.419922 5 z M 21 5 L 40 5 L 40 16 A 1 1 0 0 0 41 17 L 51 17 L 51 34 L 21 34 L 21 5 z M 42 6.5703125 L 49.730469 15 L 42 15 L 42 6.5703125 z M 9 36 L 55 36 L 55 48 L 9 48 L 9 36 z M 23.699219 37.166016 A 0.7 0.7 0 0 0 23.630859 37.169922 A 0.81 0.81 0 0 0 23.029297 37.419922 A 0.76 0.76 0 0 0 22.789062 37.960938 A 1.35 1.35 0 0 0 22.789062 38.25 A 2.32 2.32 0 0 0 22.880859 38.570312 L 22.990234 38.869141 L 24.990234 44.439453 C 25.063568 44.652786 25.137604 44.857448 25.210938 45.050781 A 2.68 2.68 0 0 0 25.470703 45.560547 A 1.13 1.13 0 0 0 25.859375 45.919922 A 1.19 1.19 0 0 0 26.449219 46.060547 A 1.17 1.17 0 0 0 27.039062 45.919922 A 1.15 1.15 0 0 0 27.429688 45.560547 A 2.59 2.59 0 0 0 27.689453 45.050781 C 27.762786 44.857448 27.836823 44.652786 27.910156 44.439453 L 29.990234 38.830078 L 30.099609 38.529297 A 2.53 2.53 0 0 0 30.189453 38.240234 A 1.22 1.22 0 0 0 30.189453 37.960938 A 0.73 0.73 0 0 0 30.080078 37.589844 A 0.82 0.82 0 0 0 29.779297 37.289062 A 0.8 0.8 0 0 0 29.369141 37.179688 A 0.74 0.74 0 0 0 28.890625 37.320312 A 0.85 0.85 0 0 0 28.640625 37.640625 C 28.587292 37.760625 28.510156 37.97263 28.410156 38.279297 L 26.410156 44.080078 L 24.460938 38.320312 A 3.63 3.63 0 0 0 24.259766 37.439453 A 0.7 0.7 0 0 0 23.699219 37.166016 z M 31.378906 37.318359 A 1 1 0 0 0 30.820312 37.509766 A 0.66 0.66 0 0 0 30.589844 38.039062 A 0.67 0.67 0 0 0 30.810547 38.560547 A 1 1 0 0 0 31.470703 38.759766 L 33.369141 38.759766 L 33.369141 45 A 1.14 1.14 0 0 0 33.609375 45.800781 A 0.82 0.82 0 0 0 34.240234 46.060547 A 0.81 0.81 0 0 0 34.859375 45.800781 A 1.15 1.15 0 0 0 35.099609 45 L 35.099609 38.759766 L 37 38.759766 A 1 1 0 0 0 37.669922 38.560547 A 0.66 0.66 0 0 0 37.890625 38.039062 A 0.67 0.67 0 0 0 37.669922 37.519531 A 1 1 0 0 0 37 37.320312 L 31.470703 37.320312 A 1 1 0 0 0 31.378906 37.318359 z M 38.910156 37.318359 A 1 1 0 0 0 38.349609 37.509766 A 0.66 0.66 0 0 0 38.119141 38.039062 A 0.67 0.67 0 0 0 38.339844 38.560547 A 1 1 0 0 0 39 38.759766 L 40.890625 38.759766 L 40.890625 45 A 1.14 1.14 0 0 0 41.130859 45.800781 A 0.82 0.82 0 0 0 41.759766 46.060547 A 0.81 0.81 0 0 0 42.380859 45.800781 A 1.15 1.15 0 0 0 42.619141 45 L 42.619141 38.759766 L 44.519531 38.759766 A 1 1 0 0 0 45.199219 38.560547 A 0.66 0.66 0 0 0 45.419922 38.039062 A 0.67 0.67 0 0 0 45.199219 37.519531 A 1 1 0 0 0 44.529297 37.320312 L 39 37.320312 A 1 1 0 0 0 38.910156 37.318359 z M 20.332031 44.289062 A 0.83 0.83 0 0 0 19.740234 44.550781 A 0.85 0.85 0 0 0 19.490234 45.169922 A 0.83 0.83 0 0 0 19.75 45.830078 A 0.91 0.91 0 0 0 20.380859 46.060547 A 0.88 0.88 0 0 0 20.990234 45.810547 A 0.9 0.9 0 0 0 20.990234 44.539062 A 0.87 0.87 0 0 0 20.359375 44.289062 A 0.83 0.83 0 0 0 20.332031 44.289062 z M 13 50 L 19 50 L 19 59 L 14.419922 59 A 1.42 1.42 0 0 1 13 57.580078 L 13 50 z M 21 50 L 51 50 L 51 57.580078 A 1.42 1.42 0 0 1 49.580078 59 L 21 59 L 21 50 z"
      ]
    },
    lucide: LucideFileText
  },
  xml: {
    customSrc: FORMAT_ICONS_DATA.xml,
    lucide: LucideCodeXml
  },
  gif: {
    customSrc: FORMAT_ICONS_DATA.gif,
    lucide: LucideImage
  },
  word: {
    customSrc: FORMAT_ICONS_DATA.word,
    svgPaths: {
      viewBox: "0 0 48 48",
      paths: [
        "M 20.5 4 C 15.823343 4 12 7.823343 12 12.5 L 12 22.5 A 1.50015 1.50015 0 0 0 12.080078 23 L 8.5 23 C 6.5850452 23 5 24.585045 5 26.5 L 5 41.5 C 5 43.414955 6.5850452 45 8.5 45 L 23.5 45 C 24.878084 45 26.075939 44.173965 26.644531 43 L 38.5 43 C 41.519774 43 44 40.519774 44 37.5 L 44 25.5 L 44 23.5 L 44 13.5 L 44 11.5 L 44 9.5 C 44 6.4802259 41.519774 4 38.5 4 L 20.5 4 z M 20.5 7 L 38.5 7 C 39.898226 7 41 8.1017741 41 9.5 L 41 11.5 L 41 13.5 C 41 14.898226 39.898226 16 38.5 16 L 20.5 16 C 18.365815 16 16.455107 16.815879 15 18.140625 L 15 12.5 C 15 9.444657 17.444657 7 20.5 7 z M 41 18.386719 L 41 23.5 L 41 25.5 C 41 26.898226 39.898226 28 38.5 28 L 27 28 L 27 26.5 C 27 24.585045 25.414955 23 23.5 23 L 15.300781 23 C 15.959156 20.700125 17.978007 19 20.5 19 L 38.5 19 C 39.399198 19 40.247721 18.775308 41 18.386719 z M 8.5 26 L 13.253906 26 A 1.50015 1.50015 0 0 0 13.740234 26 L 23.5 26 C 23.795045 26 24 26.204955 24 26.5 L 24 29.253906 A 1.50015 1.50015 0 0 0 24 29.740234 L 24 41.253906 A 1.50015 1.50015 0 0 0 23.982422 41.591797 C 23.942591 41.83407 23.761659 42 23.5 42 L 8.5 42 C 8.2049548 42 8 41.795045 8 41.5 L 8 26.5 C 8 26.204955 8.2049548 26 8.5 26 z M 12.025391 28.478516 A 1.50015 1.50015 0 0 0 10.519531 30.246094 L 11.853516 38.246094 A 1.50015 1.50015 0 0 0 14.554688 38.869141 L 16 36.839844 L 17.445312 38.869141 A 1.50015 1.50015 0 0 0 20.146484 38.246094 L 21.480469 30.246094 A 1.5007834 1.5007834 0 1 0 18.519531 29.753906 L 17.783203 34.171875 L 17.222656 33.382812 A 1.50015 1.50015 0 0 0 14.777344 33.382812 L 14.216797 34.171875 L 13.480469 29.753906 A 1.50015 1.50015 0 0 0 12.025391 28.478516 z M 41 30.386719 L 41 37.5 C 41 38.898226 39.898226 40 38.5 40 L 27 40 L 27 31 L 38.5 31 C 39.399198 31 40.247721 30.775308 41 30.386719 z"
      ]
    },
    lucide: LucideFileText
  },
  'google-docs': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-docs'],
    lucide: LucideFileText
  },
  'google-sheet': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-sheet'],
    lucide: LucideFileSpreadsheet
  },
  'google-sheets': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-sheet'],
    lucide: LucideFileSpreadsheet
  },
  'google-slides': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-slides'],
    lucide: LucidePresentation
  },
  'google-calendar': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-calendar'],
    lucide: LucideCalendar
  },
  'google-maps': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-maps'],
    lucide: LucideMapPinned
  },
  'google-contacts': {
    customSrc: (FORMAT_ICONS_DATA as any)['google-contacts'],
    lucide: LucideUser
  },
  'microsoft-word': {
    customSrc: (FORMAT_ICONS_DATA as any)['microsoft-word'],
    lucide: LucideFileText
  },
  'microsoft-excel': {
    customSrc: (FORMAT_ICONS_DATA as any)['microsoft-excel'],
    lucide: LucideFileSpreadsheet
  },
  'microsoft-powerpoint': {
    customSrc: (FORMAT_ICONS_DATA as any)['microsoft-powerpoint'],
    lucide: LucidePresentation
  },
  notion: {
    customSrc: (FORMAT_ICONS_DATA as any)['notion'],
    lucide: LucideFileText
  },
  image: {
    lucide: LucideImage
  },
  'image-plus': {
    lucide: LucideImagePlus
  },
  folder: {
    lucide: LucideFolder
  },
  'folder-open': {
    lucide: LucideFolderOpen
  },
  'monitor-smartphone': {
    lucide: LucideMonitorSmartphone
  },
  clock: {
    animated: HistoryIcon,
    lucide: LucideClock
  },
  history: {
    animated: HistoryIcon,
    lucide: LucideHistory
  },
  settings: {
    animated: SettingsIcon,
    lucide: LucideSettings
  },
  'settings-2': {
    animated: SettingsIcon,
    lucide: LucideSettings2
  },
  trash: {
    animated: Trash2Icon,
    lucide: LucideTrash2
  },
  'trash-2': {
    animated: Trash2Icon,
    lucide: LucideTrash2
  },
  check: {
    animated: CheckIcon,
    lucide: LucideCheck
  },
  'check-circle': {
    animated: CircleCheckIcon,
    lucide: LucideCheckCircle
  },
  lock: {
    lucide: LucideLock
  },
  key: {
    animated: KeyIcon,
    lucide: LucideKey
  },
  'key-round': {
    animated: KeyRoundIcon,
    lucide: LucideKeyRound
  },
  shield: {
    lucide: LucideShield
  },
  'shield-check': {
    animated: ShieldCheckIcon,
    lucide: LucideShieldCheck
  },
  zap: {
    lucide: LucideZap
  },
  'zap-off': {
    lucide: LucideZapOff
  },
  'qr-code': {
    lucide: LucideQrCode
  },
  barcode: {
    lucide: LucideBarcode
  },
  'scan-barcode': {
    lucide: LucideScanBarcode
  },

  // Category & Tool Domains
  layers: {
    lucide: LucideLayers
  },
  cpu: {
    lucide: LucideCpu
  },
  terminal: {
    animated: TerminalIcon,
    lucide: LucideTerminal
  },
  code: {
    lucide: LucideCode
  },
  database: {
    lucide: LucideDatabase
  },
  boxes: {
    lucide: LucideBoxes
  },
  sparkles: {
    animated: SparklesIcon,
    lucide: LucideSparkles
  },
  loader: {
    lucide: LucideLoader
  },
  spinner: {
    lucide: LucideLoader
  },
  'hard-drive': {
    lucide: LucideHardDrive
  },
  sliders: {
    lucide: LucideSliders
  },
  compass: {
    lucide: LucideCompass
  },
  bookmark: {
    animated: BookmarkIcon,
    lucide: LucideBookmark
  },
  star: {
    animated: StarIcon,
    lucide: LucideStar
  },
  grid: {
    lucide: LucideGrid
  },
  braces: {
    lucide: LucideBraces
  },
  'curly-braces': {
    lucide: LucideBraces
  },
  fingerprint: {
    lucide: LucideFingerprint
  },
  binary: {
    animated: BinaryIcon,
    lucide: LucideBinary
  },
  wrench: {
    lucide: LucideWrench
  },
  'maximize-2': {
    lucide: LucideMaximize2
  },
  move: {
    lucide: LucideMove
  },
  'log-in': {
    lucide: LucideLogIn
  },
  login: {
    lucide: LucideLogIn
  },
  printer: {
    lucide: LucidePrinter
  },
  print: {
    lucide: LucidePrinter
  },
  'refresh-cw': {
    lucide: LucideRefreshCw
  },
  refresh: {
    lucide: LucideRefreshCw
  },
  save: {
    lucide: LucideSave
  },
  filter: {
    lucide: LucideFilter
  },
  'layout-grid': {
    lucide: LucideLayoutGrid
  },
  list: {
    lucide: LucideList
  },
  'sliders-horizontal': {
    lucide: LucideSlidersHorizontal
  },
  'scan-qr-code': {
    lucide: LucideScanQrCode
  },
  'folder-up': {
    lucide: LucideFolderUp
  },
  'check-check': {
    lucide: LucideCheckCheck
  },
  table: {
    lucide: LucideTable
  },
  video: {
    lucide: LucideVideo
  },
  film: {
    lucide: LucideFilm
  },
  music: {
    lucide: LucideMusic
  },
  pencil: {
    lucide: LucidePencil
  },
  'square-pen': {
    lucide: LucideSquarePen
  },
  'pen-square': {
    lucide: LucideSquarePen
  },
  edit: {
    lucide: LucideSquarePen
  },
  'edit-2': {
    lucide: LucidePencil
  },
  presentation: {
    lucide: LucidePresentation
  },
  'clipboard-paste': {
    lucide: LucideClipboardPaste
  },
  'search-x': {
    lucide: LucideSearchX
  },
  bold: {
    lucide: LucideBold
  },
  italic: {
    lucide: LucideItalic
  },
  underline: {
    lucide: LucideUnderline
  },
  palette: {
    lucide: LucidePalette
  },
  swatch: {
    lucide: LucidePalette
  },
  checkerboard: {
    lucide: LucideLayoutGrid
  },
  'more-horizontal': {
    lucide: LucideEllipsis
  },
  ellipsis: {
    lucide: LucideEllipsis
  },
  'ellipsis-vertical': {
    lucide: LucideEllipsisVertical
  },
  'more-vertical': {
    lucide: LucideEllipsisVertical
  },
  heading: {
    lucide: LucideHeading
  },
  'heading-1': {
    lucide: LucideHeading1
  },
  'heading-2': {
    lucide: LucideHeading2
  },
  'heading-3': {
    lucide: LucideHeading3
  },
  strikethrough: {
    lucide: LucideStrikethrough
  },
  'remove-formatting': {
    lucide: LucideRemoveFormatting
  },
  'clear-formatting': {
    lucide: LucideRemoveFormatting
  },
  'list-ordered': {
    lucide: LucideListOrdered
  },
  quote: {
    lucide: LucideQuote
  },
  'square-terminal': {
    lucide: LucideSquareTerminal
  },
  images: {
    lucide: LucideImages
  },
  'layout-grid-circles': {
    lucide: LucideLayoutGridCircles
  },
  'edit-3': {
    lucide: LucidePencil
  },
  'alert-circle': {
    animated: CircleAlertIcon,
    lucide: LucideCircleAlert
  },
  'alert-triangle': {
    animated: CircleAlertIcon,
    lucide: LucideCircleAlert
  },
  'text-wrap': {
    lucide: LucideTextWrap
  },
  'wrap-text': {
    lucide: LucideTextWrap
  },
  globe: {
    lucide: LucideGlobe
  },
  type: {
    lucide: LucideType
  },
  mail: {
    lucide: LucideMail
  },
  'temp-email': {
    lucide: LucideMail
  },
  'temp-mail': {
    lucide: LucideMail
  },
  inbox: {
    lucide: LucideInbox
  },
  'image-converter': {
    lucide: LucideImages,
    notes: 'Used in Image Converter tool identity'
  },
  'img-converter': {
    lucide: LucideImages,
    notes: 'Used in Image Converter tool identity'
  },
  'image-compressor': {
    lucide: LucideMinimize2,
    notes: 'Used in Image Compressor tool identity'
  },
  'img-compressor': {
    lucide: LucideMinimize2,
    notes: 'Used in Image Compressor tool identity'
  },
  'imagecompressor': {
    lucide: LucideMinimize2,
    notes: 'Used in Image Compressor tool identity'
  },
  'file-converter': {
    lucide: LucideArrowLeftRight,
    notes: 'Used in Universal File Converter tool identity'
  },
  converter: {
    lucide: LucideArrowLeftRight,
    notes: 'Used in Universal File Converter tool identity'
  },
  colorstudio: {
    lucide: LucidePalette,
    notes: 'Used in Color Studio tool identity'
  },
  'color-studio': {
    lucide: LucidePalette,
    notes: 'Used in Color Studio tool identity'
  },
  devicestudio: {
    lucide: LucideActivity,
    notes: 'Used in Device Studio tool identity'
  },
  'device-studio': {
    lucide: LucideActivity,
    notes: 'Used in Device Studio tool identity'
  },
  pipette: {
    lucide: LucidePipette,
    notes: 'Eyedropper / Color Picker'
  },
  unlock: {
    lucide: LucideUnlock,
    notes: 'Unlocked state'
  },
  square: {
    lucide: LucideSquare,
    notes: 'Background / Square'
  },
  phone: {
    lucide: LucidePhone
  },
  'message-square': {
    lucide: LucideMessageSquare
  },
  'thumbs-up': {
    lucide: LucideThumbsUp
  },
  'thumbs-down': {
    lucide: LucideThumbsDown
  },
  wifi: {
    lucide: LucideWifi
  },
  'map-pin': {
    lucide: LucideMapPin
  },
  'map-pinned': {
    lucide: LucideMapPinned
  },
  'locate-fixed': {
    lucide: LucideLocateFixed
  },
  calendar: {
    lucide: LucideCalendar
  },
  user: {
    lucide: LucideUser
  },
  'share-2': {
    lucide: LucideShare2
  },
  smartphone: {
    lucide: LucideSmartphone
  },
  wallet: {
    lucide: LucideWallet
  },
  heart: {
    lucide: LucideHeart
  },
  frame: {
    lucide: LucideFrame
  },
  'arrow-left-right': {
    lucide: LucideArrowLeftRight
  },
  'arrow-right-left': {
    lucide: LucideArrowRightLeft
  },
  swap: {
    lucide: LucideArrowLeftRight
  },
  activity: {
    lucide: LucideActivity
  },
  award: {
    lucide: LucideAward
  },
  brand: {
    lucide: LucideAward
  },
  badge: {
    lucide: LucideBadge
  },
  target: {
    lucide: LucideTarget
  },
  crosshair: {
    lucide: LucideCrosshair
  },
  select: {
    lucide: LucideCrosshair
  },
  'graph-star': {
    lucide: LucideStar
  },
  'gallery-vertical-end': {
    lucide: LucideGalleryVerticalEnd
  },
  'link-2-off': {
    lucide: LucideLink2Off
  },
  'scan-eye': {
    lucide: LucideScanEye
  },
  unlink: {
    lucide: LucideUnlink
  },
  'grid-circles': {
    lucide: LucideLayoutGridCircles
  },
  'arrow-up-down': {
    lucide: LucideArrowUpDown
  },
  'bar-chart-2': {
    lucide: LucideBarChart2
  },
  'bar-chart': {
    lucide: LucideBarChart2
  },
  'chart-bar': {
    lucide: LucideBarChart2
  },
  'chevrons-up-down': {
    lucide: LucideChevronsUpDown
  },
  columns: {
    lucide: LucideColumns
  },
  'columns-2': {
    lucide: LucideColumns
  },
  split: {
    lucide: LucideColumns
  },
  'corner-up-left': {
    lucide: LucideCornerUpLeft
  },
  'file-code-2': {
    lucide: LucideFileCode2
  },
  'file-input': {
    lucide: LucideFileInput
  },
  'file-json': {
    lucide: LucideFileJson
  },
  'folder-tree': {
    lucide: LucideFolderTree
  },
  'git-diff': {
    lucide: LucideGitCompare
  },
  'git-compare': {
    lucide: LucideGitCompare
  },
  'minimize-2': {
    lucide: LucideMinimize2
  },
  network: {
    lucide: LucideNetwork
  },
  repeat: {
    lucide: LucideRepeat
  },
  'rotate-ccw': {
    lucide: LucideRotateCcw
  },
  'rotate-cw': {
    lucide: LucideRotateCw
  },
  'flip-horizontal': {
    lucide: LucideFlipHorizontal
  },
  'flip-vertical': {
    lucide: LucideFlipVertical
  },
  crop: {
    lucide: LucideCrop
  },
  ruler: {
    lucide: LucideRuler
  },
  'search-code': {
    lucide: LucideSearchCode
  },
  'shield-alert': {
    lucide: LucideShieldAlert
  },
  wand: {
    lucide: LucideWand2
  },
  'wand-2': {
    lucide: LucideWand2
  },
  'broom-sparkles': {
    lucide: LucideBroomSparkles
  },
  'zoom-in': {
    lucide: LucideZoomIn
  },
  'zoom-out': {
    lucide: LucideZoomOut
  },
  pause: {
    lucide: LucidePause
  },
  play: {
    lucide: LucidePlay
  },
  rewind: {
    lucide: LucideRewind
  },
  'fast-forward': {
    lucide: LucideFastForward
  },
  deactivate: {
    lucide: LucidePause
  },
  reactivate: {
    lucide: LucidePlay
  },
  power: {
    lucide: LucidePower
  },
  'power-off': {
    lucide: LucidePowerOff
  },
  'copy-plus': {
    lucide: LucideCopyPlus
  },
  duplicate: {
    lucide: LucideCopyPlus
  },
  'download-cloud': {
    lucide: LucideDownloadCloud
  },
  backup: {
    lucide: LucideArchive
  },
  restore: {
    lucide: LucideUploadCloud
  },
  delete: {
    lucide: LucideTrash2
  },
  qr: {
    lucide: LucideQrCode
  },
  camera: {
    lucide: LucideCamera,
    notes: 'Webcam and camera test'
  },
  webcam: {
    lucide: LucideCamera,
    notes: 'Webcam test'
  },
  'camera-off': {
    lucide: LucideCameraOff,
    notes: 'Camera turned off'
  },
  mic: {
    lucide: LucideMic,
    notes: 'Microphone test'
  },
  microphone: {
    lucide: LucideMic,
    notes: 'Microphone test'
  },
  'mic-off': {
    lucide: LucideMicOff,
    notes: 'Microphone muted'
  },
  headphones: {
    lucide: LucideHeadphones,
    notes: 'Speaker and headphone test'
  },
  headphone: {
    lucide: LucideHeadphones,
    notes: 'Headphone test'
  },
  speaker: {
    lucide: LucideVolume2,
    notes: 'Speaker test'
  },
  volume: {
    lucide: LucideVolume2,
    notes: 'Audio volume'
  },
  speed: {
    lucide: LucideGauge,
    notes: 'Internet speed test'
  },
  gauge: {
    lucide: LucideGauge,
    notes: 'Speedometer gauge'
  },
  screen: {
    lucide: LucideScreenShare,
    notes: 'Screen sharing test'
  },
  'screen-share': {
    lucide: LucideScreenShare,
    notes: 'Screen share'
  },
  monitor: {
    lucide: LucideMonitor,
    notes: 'Display monitor'
  },
  radio: {
    lucide: LucideRadio,
    notes: 'Audio broadcast / sweep'
  },
  eraser: {
    lucide: LucideEraser,
    notes: 'Eraser tool for masks'
  },
  brush: {
    lucide: LucideBrush,
    notes: 'Brush tool for painting masks'
  },
  paintbrush: {
    lucide: LucidePaintbrush,
    notes: 'Paintbrush'
  },
  'mouse-pointer': {
    lucide: LucideMousePointer2,
    notes: 'Select or move cursor'
  },
  circle: {
    lucide: LucideCircle,
    notes: 'Circle annotation tool'
  },
  signature: {
    lucide: LucideSignature,
    notes: 'Freehand drawing tool'
  },
  blend: {
    lucide: LucideBlend,
    notes: 'Blend / blur fallback'
  },
  opacity: {
    lucide: LucideOpacity,
    notes: 'Blur / opacity gradient tool'
  },
  'grid-2x2': {
    lucide: LucideGrid2x2,
    notes: '2x2 grid'
  },
  'grid-3x3': {
    lucide: LucideGrid3x3,
    notes: 'Pixelate region tool (3x3 grid)'
  },
  'paint-bucket': {
    lucide: LucidePaintBucket,
    notes: 'Solid fill annotation tool'
  },
  undo: {
    lucide: LucideUndo,
    notes: 'Undo action'
  },
  redo: {
    lucide: LucideRedo,
    notes: 'Redo action'
  },
  'background-remover': {
    lucide: LucideEraser,
    notes: 'Background Remover tool'
  },
  'remove-bg': {
    lucide: LucideEraser,
    notes: 'Background Remover tool alias'
  },
  'watermark-remover': {
    lucide: LucideWand2,
    notes: 'Watermark Remover tool'
  },
  watermark: {
    lucide: LucideWand2,
    notes: 'Watermark Remover tool alias'
  },
  'photo-metadata': {
    animated: ShieldCheckIcon,
    lucide: LucideShieldCheck,
    notes: 'Photo Metadata Viewer & Remover tool'
  },
  'metadata-remover': {
    animated: ShieldCheckIcon,
    lucide: LucideShieldCheck,
    notes: 'Photo Metadata Viewer & Remover tool alias'
  },
  'exif-remover': {
    animated: ShieldCheckIcon,
    lucide: LucideShieldCheck,
    notes: 'Photo Metadata Viewer & Remover tool alias'
  },
  hand: {
    lucide: LucideHand,
    notes: 'Hand/Pan tool'
  },
  'arrow-down': {
    lucide: LucideArrowDown
  },
  'grip-vertical': {
    lucide: LucideGripVertical,
    notes: 'Drag reorder handle'
  },
  'file-plus': {
    lucide: LucideFilePlus
  },
  scissors: {
    lucide: LucideScissors,
    notes: 'Split PDF tool'
  },
  merge: {
    lucide: LucideMerge,
    notes: 'Merge PDF tool'
  },
  'pdf-merge': {
    lucide: LucideMerge,
    notes: 'PDF Merge tool identity'
  },
  'pdf-split': {
    lucide: LucideScissors,
    notes: 'PDF Split tool identity'
  },
  'pdf-compress': {
    lucide: LucideMinimize2,
    notes: 'PDF Compress tool identity'
  },
  'pdf-organize': {
    lucide: LucideLayoutGrid,
    notes: 'PDF Organize tool identity'
  },
  'pdf-crop': {
    lucide: LucideCrop,
    notes: 'PDF Crop tool identity'
  },
  'audio-trimmer': {
    lucide: LucideScissors,
    notes: 'Audio Trimmer tool identity'
  },
  'audio-converter': {
    lucide: LucideArrowLeftRight,
    notes: 'Audio Converter tool identity'
  },
  'video-trimmer': {
    lucide: LucideVideo,
    notes: 'Video Editor tool identity'
  },
  'gif-maker': {
    lucide: LucideSparkles,
    notes: 'GIF Maker tool identity'
  },
  sticker: {
    lucide: LucideSticker,
    notes: 'GIF stickers panel icon'
  },
  smile: {
    lucide: LucideSmile,
    notes: 'GIF and emoji panel icon'
  },
  'list-video': {
    lucide: LucideListVideo,
    notes: 'Multi-clip sequence panel icon'
  },
  'smile-plus': {
    lucide: LucideSmilePlus,
    notes: 'Face slightly smiling plus icon'
  },
  'face-slightly-smiling-plus': {
    lucide: LucideSmilePlus,
    notes: 'GIF stickers studio rail icon'
  },
  'loader-circle': {
    lucide: LucideLoaderCircle,
    notes: 'Spinning loading indicator'
  },
  'arrow-up-to-line': {
    lucide: LucideArrowUpToLine,
    notes: 'Bring layer to front'
  },
  'arrow-down-to-line': {
    lucide: LucideArrowDownToLine,
    notes: 'Send layer to back'
  },
  'file-video': {
    lucide: LucideFileVideo,
    notes: 'Video output format panel icon'
  },
  'pen-tool': {
    lucide: LucidePenTool,
    notes: 'Annotate frame panel icon'
  },
  'audio-waveform': {
    lucide: LucideAudioWaveform,
    notes: 'Audio loudness panel icon'
  },
  'align-left': {
    lucide: LucideAlignLeft,
    notes: 'Text align left'
  },
  'align-center': {
    lucide: LucideAlignCenter,
    notes: 'Text align center'
  },
  'align-right': {
    lucide: LucideAlignRight,
    notes: 'Text align right'
  },
  'google-drive': {
    customSrc: CLOUD_BRAND_ICONS.googleDrive,
    preserveColor: true,
    category: 'brand',
    notes: 'Official Google Drive logo'
  },
  drive: {
    customSrc: CLOUD_BRAND_ICONS.googleDrive,
    preserveColor: true,
    category: 'brand',
    notes: 'Official Google Drive logo alias'
  },
  dropbox: {
    customSrc: CLOUD_BRAND_ICONS.dropbox,
    preserveColor: true,
    category: 'brand',
    notes: 'Official Dropbox logo'
  },
  onedrive: {
    customSrc: CLOUD_BRAND_ICONS.oneDrive,
    preserveColor: true,
    category: 'brand',
    notes: 'Official OneDrive logo'
  }
};
