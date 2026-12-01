// client/apps/tool-docs/src/app/utils/tool-doc-templates.util.ts

import {
  ToolDocSection,
  ToolDocSectionType,
  ToolTemplateCategory,
  ToolTemplateDefinition
} from '../models/tool-doc.model';

export const TOOL_TEMPLATE_CATEGORIES: Array<{ id: ToolTemplateCategory; label: string }> = [
  { id: 'all', label: 'All Sections' },
  { id: 'essentials', label: 'Overview & Features' },
  { id: 'media', label: 'Visuals & Video' },
  { id: 'guides', label: 'Setup & Usage' },
  { id: 'evaluation', label: 'Pros, Pricing & Compare' },
  { id: 'conversion', label: 'Call to Action & FAQ' },
  { id: 'content', label: 'Updates & Rich Content' }
];

export const TOOL_PLATFORM_OPTIONS: string[] = [
  'Web',
  'macOS',
  'Windows',
  'Linux',
  'iOS',
  'Android',
  'CLI',
  'API / SDK',
  'Chrome Extension',
  'VS Code',
  'Self-Hosted'
];

export const TOOL_SECTION_TEMPLATES: ToolTemplateDefinition[] = [
  {
    id: 'tpl-overview',
    sectionType: 'overview',
    category: 'essentials',
    name: 'Product Overview',
    shortLabel: 'Overview',
    description: 'Explain clearly what this tool does, the problem it solves, and who it is built for.',
    guidance: 'Describe the core purpose in plain language so a first-time reader immediately understands what the product does.',
    previewStyle: 'prose',
    build: (uid) => ({
      id: uid(),
      type: 'overview',
      title: 'Overview',
      body: '',
      audience: ''
    })
  },
  {
    id: 'tpl-feature-grid',
    sectionType: 'features',
    category: 'essentials',
    name: 'Feature Grid',
    shortLabel: 'Key Features',
    description: 'Showcase standout capabilities in clean scannable cards with icons and explanations.',
    guidance: 'Explain what makes this feature useful to your users.',
    previewStyle: 'grid',
    build: (uid) => ({
      id: uid(),
      type: 'features',
      title: 'Key Features',
      featureLayout: 'grid',
      features: [
        { id: uid(), title: '', description: '', icon: 'sparkles' },
        { id: uid(), title: '', description: '', icon: 'zap' }
      ]
    })
  },
  {
    id: 'tpl-feature-list',
    sectionType: 'features',
    category: 'essentials',
    name: 'Feature List',
    shortLabel: 'Feature List',
    description: 'Structured stacked feature breakdown ideal for detailed technical capabilities.',
    guidance: 'Focus on concrete capabilities and outcomes rather than marketing slogans.',
    previewStyle: 'list',
    build: (uid) => ({
      id: uid(),
      type: 'features',
      title: 'Capabilities & Features',
      featureLayout: 'list',
      features: [
        { id: uid(), title: '', description: '', icon: 'check' }
      ]
    })
  },
  {
    id: 'tpl-use-cases',
    sectionType: 'use_cases',
    category: 'essentials',
    name: 'Use Case Cards',
    shortLabel: 'Use Cases',
    description: 'Highlight real workflows and practical scenarios where teams rely on this tool.',
    guidance: 'Show specific tasks or roles (for example, debugging webhooks or cleaning CSV exports).',
    previewStyle: 'grid',
    build: (uid) => ({
      id: uid(),
      type: 'use_cases',
      title: 'Practical Use Cases',
      useCases: [
        { id: uid(), title: '', audience: '', description: '' }
      ]
    })
  },
  {
    id: 'tpl-integrations',
    sectionType: 'integrations',
    category: 'essentials',
    name: 'Integrations & API',
    shortLabel: 'Integrations',
    description: 'Document compatible apps, plugins, webhooks, APIs, or supported import/export formats.',
    guidance: 'Highlight what platforms connect smoothly with this tool and how data flows between them.',
    previewStyle: 'integrations',
    build: (uid) => ({
      id: uid(),
      type: 'integrations',
      title: 'Integrations & Ecosystem',
      integrations: [
        { id: uid(), name: '', kind: 'native', description: '', url: '' }
      ]
    })
  },
  {
    id: 'tpl-screenshots',
    sectionType: 'screenshots',
    category: 'media',
    name: 'Screenshot Gallery',
    shortLabel: 'Screenshots',
    description: 'Upload product screenshots with descriptive captions and accessible alt text.',
    guidance: 'Add alt text describing what appears on screen so screen readers and search engines understand the visual.',
    previewStyle: 'gallery',
    build: (uid) => ({
      id: uid(),
      type: 'screenshots',
      title: 'Screenshots & Interface Preview',
      galleryLayout: 'grid',
      screenshots: []
    })
  },
  {
    id: 'tpl-video-demo',
    sectionType: 'video_demo',
    category: 'media',
    name: 'Video Demo',
    shortLabel: 'Video Demo',
    description: 'Embed a YouTube, Vimeo, or uploaded product walkthrough directly in your documentation.',
    guidance: 'Paste a direct YouTube or Vimeo link, or upload a short MP4/WebM demo recording.',
    previewStyle: 'video',
    build: (uid) => ({
      id: uid(),
      type: 'video_demo',
      title: 'Video Walkthrough',
      videoUrl: '',
      videoTitle: '',
      videoDescription: ''
    })
  },
  {
    id: 'tpl-getting-started',
    sectionType: 'getting_started',
    category: 'guides',
    name: 'Step-by-Step Guide',
    shortLabel: 'Getting Started',
    description: 'Walk readers through setup or first usage in clear numbered steps with optional commands.',
    guidance: 'Keep each step focused on one action so readers can follow from start to finish without guessing.',
    previewStyle: 'steps',
    build: (uid) => ({
      id: uid(),
      type: 'getting_started',
      title: 'Getting Started',
      steps: [
        { id: uid(), title: '', description: '', code: '', codeLanguage: 'bash' },
        { id: uid(), title: '', description: '', code: '', codeLanguage: 'json' }
      ]
    })
  },
  {
    id: 'tpl-requirements',
    sectionType: 'requirements',
    category: 'guides',
    name: 'System Requirements',
    shortLabel: 'Requirements',
    description: 'Specify supported browsers, OS versions, runtimes, hardware specs, or permissions.',
    guidance: 'Help readers verify environment compatibility upfront by separating required specs from optional recommendations.',
    previewStyle: 'specs',
    build: (uid) => ({
      id: uid(),
      type: 'requirements',
      title: 'Requirements & Compatibility',
      requirements: [
        { id: uid(), label: '', value: '', level: 'required', note: '' }
      ]
    })
  },
  {
    id: 'tpl-shortcuts',
    sectionType: 'shortcuts',
    category: 'guides',
    name: 'Shortcuts & Commands',
    shortLabel: 'Shortcuts',
    description: 'Share keyboard hotkeys, slash triggers, or quick CLI commands as a scannable cheat sheet.',
    guidance: 'Separate multi-key chords with "+" (for example "Ctrl + K" or "Cmd + Shift + P") for automatic keycap formatting.',
    previewStyle: 'shortcuts',
    build: (uid) => ({
      id: uid(),
      type: 'shortcuts',
      title: 'Shortcuts & Quick Actions',
      shortcuts: [
        { id: uid(), keys: '', action: '', context: '' }
      ]
    })
  },
  {
    id: 'tpl-troubleshooting',
    sectionType: 'troubleshooting',
    category: 'guides',
    name: 'Troubleshooting & Fixes',
    shortLabel: 'Troubleshooting',
    description: 'Pair common errors or symptoms with likely causes and verified resolution steps.',
    guidance: 'Describe the exact symptom users recognize and lead with the fastest confirmed fix.',
    previewStyle: 'troubleshooting',
    build: (uid) => ({
      id: uid(),
      type: 'troubleshooting',
      title: 'Troubleshooting & Common Fixes',
      troubleshooting: [
        { id: uid(), issue: '', cause: '', solution: '', code: '' }
      ]
    })
  },
  {
    id: 'tpl-advantages',
    sectionType: 'advantages',
    category: 'evaluation',
    name: 'Advantages',
    shortLabel: 'Advantages',
    description: 'Summarize the core benefits and reasons readers choose this product.',
    guidance: 'List measurable or architectural advantages (speed, offline support, open standard, etc.).',
    previewStyle: 'list',
    build: (uid) => ({
      id: uid(),
      type: 'advantages',
      title: 'Key Advantages',
      bullets: ['']
    })
  },
  {
    id: 'tpl-limitations',
    sectionType: 'limitations',
    category: 'evaluation',
    name: 'Limitations List',
    shortLabel: 'Limitations',
    description: 'Document known constraints, missing features, or file/platform limits honestly.',
    guidance: 'Set clear expectations about what is unsupported or restricted so users avoid surprises.',
    previewStyle: 'list',
    build: (uid) => ({
      id: uid(),
      type: 'limitations',
      title: 'Known Limitations',
      limitations: [
        { id: uid(), title: '', category: '', explanation: '' }
      ]
    })
  },
  {
    id: 'tpl-security',
    sectionType: 'security',
    category: 'evaluation',
    name: 'Privacy & Security',
    shortLabel: 'Security & Privacy',
    description: 'Clarify local vs. cloud processing, encryption, data retention, telemetry, and compliance.',
    guidance: 'Be transparent about where user data lives, whether anything is logged, and supported compliance standards.',
    previewStyle: 'security',
    build: (uid) => ({
      id: uid(),
      type: 'security',
      title: 'Security & Data Handling',
      securityItems: [
        { id: uid(), title: '', badge: '', detail: '', url: '' }
      ]
    })
  },
  {
    id: 'tpl-pricing',
    sectionType: 'pricing',
    category: 'evaluation',
    name: 'Pricing Cards',
    shortLabel: 'Pricing',
    description: 'Present free tiers, paid plans, billing cadence, or "Contact for pricing" transparently.',
    guidance: 'If exact pricing is unavailable or custom, choose "Contact for pricing" or "Not specified" instead of guessing.',
    previewStyle: 'pricing',
    build: (uid) => ({
      id: uid(),
      type: 'pricing',
      title: 'Pricing & Plans',
      plans: [
        {
          id: uid(),
          name: '',
          pricingMode: 'free',
          priceLabel: '',
          billingPeriod: '',
          description: '',
          features: [''],
          recommended: false
        }
      ]
    })
  },
  {
    id: 'tpl-pros-cons',
    sectionType: 'pros_cons',
    category: 'evaluation',
    name: 'Pros & Cons',
    shortLabel: 'Pros & Cons',
    description: 'Balanced two-column breakdown of product strengths and trade-offs.',
    guidance: 'Keep points factual and concise so readers can evaluate fit quickly.',
    previewStyle: 'split',
    build: (uid) => ({
      id: uid(),
      type: 'pros_cons',
      title: 'Pros & Cons',
      pros: [''],
      cons: ['']
    })
  },
  {
    id: 'tpl-alternatives',
    sectionType: 'alternatives',
    category: 'evaluation',
    name: 'Alternatives Grid',
    shortLabel: 'Alternatives',
    description: 'Link readers to comparable tools or complementary software.',
    guidance: 'Mention comparable tools and briefly note when a reader might pick one over the other.',
    previewStyle: 'grid',
    build: (uid) => ({
      id: uid(),
      type: 'alternatives',
      title: 'Similar Tools & Alternatives',
      alternatives: [
        { id: uid(), name: '', description: '', url: '', pricingLabel: '' }
      ]
    })
  },
  {
    id: 'tpl-comparison-table',
    sectionType: 'comparison_table',
    category: 'evaluation',
    name: 'Comparison Table',
    shortLabel: 'Comparison Table',
    description: 'Compare tools or plans side by side across concrete attributes.',
    guidance: 'Leave unavailable cells blank to display "Not specified" cleanly instead of inventing data.',
    previewStyle: 'table',
    build: (uid) => ({
      id: uid(),
      type: 'comparison_table',
      title: 'Feature & Plan Comparison',
      comparisonColumns: ['This Tool', 'Alternative'],
      comparisonRows: [
        { id: uid(), attribute: '', values: ['', ''] }
      ]
    })
  },
  {
    id: 'tpl-faq',
    sectionType: 'faq',
    category: 'conversion',
    name: 'FAQ Accordion',
    shortLabel: 'FAQ',
    description: 'Answer common questions in an interactive collapsible Q&A layout.',
    guidance: 'Write real questions users ask before adopting the tool.',
    previewStyle: 'accordion',
    build: (uid) => ({
      id: uid(),
      type: 'faq',
      title: 'Frequently Asked Questions',
      faqs: [
        { id: uid(), question: '', answer: '' }
      ]
    })
  },
  {
    id: 'tpl-cta',
    sectionType: 'cta',
    category: 'conversion',
    name: 'CTA Banner',
    shortLabel: 'Call to Action',
    description: 'Add a clear action button taking readers to the official website, launch URL, or download page.',
    guidance: 'Add a button that takes readers to the official website or opens the live tool.',
    previewStyle: 'banner',
    build: (uid) => ({
      id: uid(),
      type: 'cta',
      title: 'Get Started',
      ctaHeadline: '',
      ctaDescription: '',
      ctaPrimaryLabel: 'Visit Official Website',
      ctaPrimaryUrl: '',
      ctaPrimaryStyle: 'primary',
      ctaSecondaryLabel: '',
      ctaSecondaryUrl: ''
    })
  },
  {
    id: 'tpl-custom-blocks',
    sectionType: 'custom',
    category: 'content',
    name: 'Custom Rich Content',
    shortLabel: 'Rich Content',
    description: 'Combine headings, prose, code snippets, callouts, diagrams, tables, links, buttons, or slide embeds.',
    guidance: 'Add modular content blocks such as diagrams, presentations, code blocks, callouts, or tables.',
    previewStyle: 'blocks',
    build: (uid) => ({
      id: uid(),
      type: 'custom',
      title: 'Additional Documentation',
      blocks: [
        { id: uid(), type: 'paragraph', text: '' }
      ]
    })
  },
  {
    id: 'tpl-changelog',
    sectionType: 'changelog',
    category: 'content',
    name: 'Changelog & Releases',
    shortLabel: 'Changelog',
    description: 'Document version milestones, newly shipped features, bug fixes, and breaking changes.',
    guidance: 'Highlight what changed for users in each release and clearly flag any breaking updates.',
    previewStyle: 'timeline',
    build: (uid) => ({
      id: uid(),
      type: 'changelog',
      title: 'Changelog & Release Notes',
      releases: [
        { id: uid(), version: '', date: '', kind: 'feature', summary: '', highlights: [''] }
      ]
    })
  }
];

export function getSectionTemplateMeta(type: ToolDocSectionType): ToolTemplateDefinition | undefined {
  return TOOL_SECTION_TEMPLATES.find(t => t.sectionType === type);
}

export function getSectionTypeLabel(type: ToolDocSectionType): string {
  return getSectionTemplateMeta(type)?.shortLabel || 'Section';
}

export function isSectionEmpty(section: ToolDocSection): boolean {
  switch (section.type) {
    case 'overview':
      return !(section.body?.trim() || section.audience?.trim());
    case 'features':
      return !(section.features || []).some(f => f.title.trim() || f.description.trim());
    case 'use_cases':
      return !(section.useCases || []).some(u => u.title.trim() || u.description.trim());
    case 'screenshots':
      return !(section.screenshots || []).some(s => s.url.trim());
    case 'video_demo':
      return !(section.videoUrl?.trim());
    case 'getting_started':
      return !(section.steps || []).some(s => s.title.trim() || s.description.trim() || s.code?.trim());
    case 'requirements':
      return !(section.requirements || []).some(r => r.label.trim() || r.value.trim() || r.note?.trim());
    case 'integrations':
      return !(section.integrations || []).some(i => i.name.trim() || i.description?.trim());
    case 'shortcuts':
      return !(section.shortcuts || []).some(s => s.keys.trim() || s.action.trim());
    case 'troubleshooting':
      return !(section.troubleshooting || []).some(t => t.issue.trim() || t.solution.trim() || t.code?.trim());
    case 'advantages':
      return !(section.bullets || []).some(b => b.trim());
    case 'limitations':
      return !(section.limitations || []).some(l => l.title.trim() || l.explanation.trim());
    case 'security':
      return !(section.securityItems || []).some(s => s.title.trim() || s.detail.trim());
    case 'pricing':
      return !(section.plans || []).some(p => p.name.trim() || p.priceLabel?.trim() || p.description?.trim() || p.features.some(f => f.trim()));
    case 'pros_cons':
      return !(section.pros || []).some(p => p.trim()) && !(section.cons || []).some(c => c.trim());
    case 'alternatives':
      return !(section.alternatives || []).some(a => a.name.trim() || a.description.trim());
    case 'comparison_table':
      return !(section.comparisonRows || []).some(r => r.attribute.trim() || r.values.some(v => v.trim()));
    case 'faq':
      return !(section.faqs || []).some(q => q.question.trim() || q.answer.trim());
    case 'cta':
      return !(section.ctaHeadline?.trim() || section.ctaPrimaryUrl?.trim());
    case 'changelog':
      return !(section.releases || []).some(r => r.version.trim() || r.summary?.trim() || r.highlights.some(h => h.trim()));
    case 'custom':
      return !(section.blocks || []).some(b => {
        if (b.text?.trim() || b.url?.trim() || b.fileUrl?.trim() || b.toggleTitle?.trim()) return true;
        if (b.items?.some(i => i.trim())) return true;
        if (b.tableData?.rows?.some(r => r.some(c => c.trim()))) return true;
        if (b.images?.some(img => img.url.trim())) return true;
        return false;
      });
  }
}

export const LIMITATION_CATEGORY_EXAMPLES: readonly string[] = [
  'Performance',
  'File Size',
  'Browser Support',
  'Authentication',
  'Offline Mode',
  'Rate Limits',
  'Concurrency',
  'Memory Cap',
  'Mobile UX',
  'Security',
  'Privacy',
  'CORS / Network',
  'API Quotas',
  'Formatting',
  'Exports',
  'Imports',
  'Encoding',
  'Accessibility',
  'Localization',
  'Compatibility',
  'Permissions',
  'Pricing / Tier',
  'Storage',
  'Latency',
  'Validation',
  'CLI / Terminal',
  'Plugins',
  'Sync',
  'Versioning',
  'Known Bugs'
];

export function parseLimitationCategories(category?: string, categories?: string[]): string[] {
  const source = Array.isArray(categories) && categories.length > 0
    ? categories
    : (category || '').split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of source) {
    const clean = (raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export const PRICING_TAG_OPTIONS: Array<{ value: string; label: string; keywords?: string }> = [
  { value: 'Free', label: 'Free', keywords: 'free $0 zero cost public' },
  { value: 'Freemium', label: 'Freemium', keywords: 'free tier upgrade paid limits' },
  { value: 'Premium', label: 'Premium', keywords: 'paid pro commercial tier' },
  { value: 'Paid', label: 'Paid', keywords: 'commercial buy purchase' },
  { value: 'Subscription', label: 'Subscription', keywords: 'monthly annual recurring saas' },
  { value: 'Open Source', label: 'Open Source', keywords: 'oss mit apache gpl free self hosted' },
  { value: 'Enterprise', label: 'Enterprise', keywords: 'team org custom sla sso' },
  { value: 'One-Time License', label: 'One-Time License', keywords: 'lifetime perpetual single payment' },
  { value: 'Pay Per Use', label: 'Pay Per Use', keywords: 'metered usage api credits tokens' },
  { value: 'Trial + Paid', label: 'Trial + Paid', keywords: 'free trial days pro' },
  { value: 'Self-Hosted Free', label: 'Self-Hosted Free', keywords: 'docker self host community local' },
  { value: 'Open Core', label: 'Open Core', keywords: 'community plus paid enterprise' },
  { value: 'BYOK (Bring Your Own Key)', label: 'BYOK (Bring Your Own Key)', keywords: 'api key openai anthropic gemini' },
  { value: 'Sponsorware', label: 'Sponsorware', keywords: 'github sponsors supporter early access' },
  { value: 'Ad-Supported', label: 'Ad-Supported', keywords: 'free ads' },
  { value: 'Beta / Early Access', label: 'Beta / Early Access', keywords: 'preview waitlist free' },
  { value: 'Contact Sales', label: 'Contact Sales', keywords: 'custom quote' }
];

export function formatToolPricingLabel(pricing?: string, isOpenSource?: boolean): string {
  switch ((pricing || '').toUpperCase()) {
    case 'OPEN_SOURCE': return 'Open Source';
    case 'FREEMIUM': return 'Freemium';
    case 'SUBSCRIPTION': return 'Subscription';
    case 'PAID': return 'Paid';
    case 'CONTACT': return 'Custom Pricing';
    case 'CUSTOM': return 'Custom';
    case 'FREE': return isOpenSource ? 'Open Source' : 'Free';
    default: return isOpenSource ? 'Open Source' : 'Free';
  }
}
