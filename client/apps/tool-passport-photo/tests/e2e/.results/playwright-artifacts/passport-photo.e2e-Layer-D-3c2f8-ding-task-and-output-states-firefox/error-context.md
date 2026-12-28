# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: passport-photo.e2e.spec.ts >> Layer D: Accessibility (axe-core & Accessible Names) >> WCAG AA axe-core scan & accessible name check across landing, task, and output states
- Location: passport-photo.e2e.spec.ts:627:3

# Error details

```
Error: Landing WCAG AA axe violations

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 42

- Array []
+ Array [
+   Object {
+     "description": "Ensure the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds",
+     "help": "Elements must meet minimum color contrast ratio thresholds",
+     "id": "color-contrast",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "failureSummary": "Fix any of the following:
+   Element has insufficient color contrast of 3.67 (foreground color: #ffffff, background color: #3b82f6, font size: 11.3pt (15px), font weight: bold). Expected contrast ratio of 4.5:1",
+         "html": "<span _ngcontent-ng-c916902814=\"\">Select Photo</span>",
+         "target": Array [
+           ".pp-hero-select-btn > span[_ngcontent-ng-c916902814=\"\"]",
+         ],
+       },
+     ],
+   },
+   Object {
+     "description": "Ensure that elements labelled through their content must have their visible text as part of their accessible name",
+     "help": "Elements must have their visible text as part of their accessible name",
+     "id": "label-content-name-mismatch",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "failureSummary": "Fix any of the following:
+   Text inside the element is not included in the accessible name",
+         "html": "<button _ngcontent-ng-c2506210810=\"\" type=\"button\" class=\"ts-nav-action-btn hide-xs\" aria-label=\"Copy link to tool\">",
+         "target": Array [
+           "button[aria-label=\"Copy link to tool\"]",
+         ],
+       },
+       Object {
+         "failureSummary": "Fix any of the following:
+   Text inside the element is not included in the accessible name",
+         "html": "<button _ngcontent-ng-c2506210810=\"\" type=\"button\" class=\"ts-nav-action-btn ts-save-btn hide-xs\" aria-label=\"Add to favorites\">",
+         "target": Array [
+           ".ts-save-btn",
+         ],
+       },
+     ],
+   },
+ ]
```

# Page snapshot

```yaml
- generic [ref=e4]:
  - link "Skip to content" [ref=e5] [cursor=pointer]:
    - /url: "#main-content"
  - status [ref=e7]:
    - generic [ref=e9]:
      - text: Hover edge or press
      - generic [ref=e10]: ⌘B
      - text: for tools
    - button "Dismiss hint" [ref=e11] [cursor=pointer]
  - generic [ref=e17]:
    - banner [ref=e20]:
      - generic [ref=e21]:
        - link "Acklet" [ref=e22] [cursor=pointer]:
          - /url: http://tools.acklet.com
        - generic [aria-hidden] [ref=e28]: /
        - 'generic "Current tool: Passport Photo" [ref=e29]': Passport Photo
      - navigation "Tool sections" [ref=e31]:
        - generic [ref=e32]:
          - link "Tool" [ref=e33] [cursor=pointer]:
            - /url: "#tool"
          - link "About" [ref=e34] [cursor=pointer]:
            - /url: "#about"
          - link "How to use" [ref=e35] [cursor=pointer]:
            - /url: "#how-to-use"
          - link "FAQ" [ref=e36] [cursor=pointer]:
            - /url: "#faq"
          - link "Related" [ref=e37] [cursor=pointer]:
            - /url: "#related"
      - generic [ref=e38]:
        - button "Copy link to tool" [ref=e39] [cursor=pointer]:
          - generic [ref=e45]: Share
        - button "Add to favorites" [ref=e46] [cursor=pointer]:
          - generic [ref=e50]: Save
        - button "Switch to light theme" [ref=e52] [cursor=pointer]
    - generic [ref=e54]:
      - generic:
        - complementary [aria-hidden]:
          - generic:
            - generic:
              - link:
                - /url: http://tools.acklet.com
                - generic: All tools
              - button:
                - generic: Search tools
                - generic: ⌘K
            - generic:
              - generic:
                - navigation:
                  - generic: Categories
                  - list:
                    - listitem:
                      - button [expanded]:
                        - generic: Utilities
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://clipboard.acklet.com
                                - generic: Online Clipboard
                            - listitem:
                              - link:
                                - /url: http://qr.acklet.com
                                - generic: QR Code Generator
                            - listitem:
                              - link:
                                - /url: http://barcode.acklet.com
                                - generic: Barcode Generator
                            - listitem:
                              - link:
                                - /url: http://temp-email.acklet.com
                                - generic: Temporary Email
                    - listitem:
                      - button [expanded]:
                        - generic: Formatters
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://datalens.acklet.com
                                - generic: DataLens
                    - listitem:
                      - button [expanded]:
                        - generic: Media
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://image-converter.acklet.com
                                - generic: Image Converter
                            - listitem:
                              - link:
                                - /url: http://image-compressor.acklet.com
                                - generic: Image Compressor
                    - listitem:
                      - button [expanded]:
                        - generic: Design
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://colorstudio.acklet.com
                                - generic: Color Studio
                    - listitem:
                      - button [expanded]:
                        - generic: Diagnostics
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://devicestudio.acklet.com
                                - generic: Device Studio
                    - listitem:
                      - button [expanded]:
                        - generic: Converters
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://file-converter.acklet.com
                                - generic: File Converter
                    - listitem:
                      - button [expanded]:
                        - generic: Links/Web
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://urlshortener.acklet.com
                                - generic: URL Shortener
                    - listitem:
                      - button [expanded]:
                        - generic: Images
                      - generic:
                        - generic:
                          - list:
                            - listitem:
                              - link:
                                - /url: http://watermark-remover.acklet.com
                                - generic: Watermark Remover
                            - listitem:
                              - link:
                                - /url: http://passport-photo.acklet.com
                                - generic: Passport Photo
            - generic:
              - link [ref=e55] [cursor=pointer]:
                - /url: http://acklet.com/community/help
              - button [ref=e62] [cursor=pointer]
      - main [ref=e68]:
        - heading "Passport & ID Photo Resizer" [level=1] [ref=e69]
        - generic [ref=e75]:
          - button "Choose a passport photo to upload" [ref=e76]
          - region "Final photo output" [ref=e77]:
            - generic [ref=e78]:
              - generic [ref=e79]: Ready to download
              - heading "Your photo is ready" [level=2] [ref=e86]
              - button "Click to rename output file" [ref=e88] [cursor=pointer]:
                - generic [ref=e89]: size-800x600-india-passport-413x413.jpg
            - img "Final India Passport photo, 413 by 413 pixels" [ref=e96]
            - generic [ref=e97]:
              - generic [ref=e98]: India Passport
              - generic [ref=e99]: 413 × 413 px
              - generic [ref=e100]: 300 DPI
              - generic [ref=e101]: 12.4 KB
              - generic [ref=e102]: jpg
            - generic [ref=e103]:
              - button "Download" [ref=e104]
              - button "Back to Editor" [ref=e112]
              - button "Start Over" [ref=e119]
```

# Test source

```ts
  621 |       `Mobile controls below 44x44px touch target: ${JSON.stringify(allTargetFailures)}`
  622 |     ).toEqual([]);
  623 |   });
  624 | });
  625 | 
  626 | test.describe('Layer D: Accessibility (axe-core & Accessible Names)', () => {
  627 |   test('WCAG AA axe-core scan & accessible name check across landing, task, and output states', async ({ page }, testInfo) => {
  628 |     const checkAccessibleNames = async (stateLabel: string) => {
  629 |       return page.evaluate((state) => {
  630 |         const interactive = Array.from(
  631 |           document.querySelectorAll('button, [role="button"], [role="radio"], [role="menuitem"], img, canvas[role="img"]')
  632 |         ) as HTMLElement[];
  633 |         const missing: Array<{ state: string; tag: string; className: string; html: string }> = [];
  634 |         for (const el of interactive) {
  635 |           const style = window.getComputedStyle(el);
  636 |           if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
  637 |           if (el.closest('[aria-hidden="true"]') || el.closest('[inert]')) continue;
  638 |           const rect = el.getBoundingClientRect();
  639 |           if (rect.width <= 0 || rect.height <= 0) continue;
  640 | 
  641 |           let name = '';
  642 |           if (el.tagName.toLowerCase() === 'img') {
  643 |             name = (el as HTMLImageElement).alt?.trim() || el.getAttribute('aria-label')?.trim() || '';
  644 |           } else {
  645 |             const ariaLabel = el.getAttribute('aria-label')?.trim() || '';
  646 |             const labelledBy = el.getAttribute('aria-labelledby')?.trim() || '';
  647 |             const text = el.innerText?.trim() || '';
  648 |             const title = el.getAttribute('title')?.trim() || '';
  649 |             name = ariaLabel || labelledBy || text || title;
  650 |           }
  651 | 
  652 |           if (!name) {
  653 |             missing.push({
  654 |               state,
  655 |               tag: el.tagName.toLowerCase(),
  656 |               className: typeof el.className === 'string' ? el.className : '',
  657 |               html: el.outerHTML.slice(0, 180)
  658 |             });
  659 |           }
  660 |         }
  661 |         return missing;
  662 |       }, stateLabel);
  663 |     };
  664 | 
  665 |     const summarizeAxe = (res: Awaited<ReturnType<AxeBuilder['analyze']>>) =>
  666 |       res.violations.map(v => ({
  667 |         id: v.id,
  668 |         impact: v.impact,
  669 |         description: v.description,
  670 |         help: v.help,
  671 |         nodes: v.nodes.map(n => ({
  672 |           target: n.target,
  673 |           html: n.html.slice(0, 200),
  674 |           failureSummary: n.failureSummary
  675 |         }))
  676 |       }));
  677 | 
  678 |     // 1. Landing state
  679 |     await page.goto('/');
  680 |     await expect(page.locator('app-passport-upload-landing')).toBeVisible();
  681 |     const landingAxe = await new AxeBuilder({ page })
  682 |       .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  683 |       .analyze();
  684 |     const landingMissingNames = await checkAccessibleNames('landing');
  685 | 
  686 |     // 2. Post-upload Task state
  687 |     await uploadViaFileInput(page, 'size-800x600.jpg');
  688 |     await waitForEditorPreviewReady(page);
  689 |     const taskAxe = await new AxeBuilder({ page })
  690 |       .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  691 |       .analyze();
  692 |     const taskMissingNames = await checkAccessibleNames('task');
  693 | 
  694 |     // 3. Output state
  695 |     await page.locator('button.pp-cta-download').click();
  696 |     await expect(page.locator('.pp-downloaded-page')).toBeVisible();
  697 |     const outputAxe = await new AxeBuilder({ page })
  698 |       .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
  699 |       .analyze();
  700 |     const outputMissingNames = await checkAccessibleNames('output');
  701 | 
  702 |     const landingViolations = summarizeAxe(landingAxe);
  703 |     const taskViolations = summarizeAxe(taskAxe);
  704 |     const outputViolations = summarizeAxe(outputAxe);
  705 |     const missingNames = [...landingMissingNames, ...taskMissingNames, ...outputMissingNames];
  706 | 
  707 |     await attachMetrics(testInfo, {
  708 |       a11y: {
  709 |         landingViolationCount: landingViolations.length,
  710 |         taskViolationCount: taskViolations.length,
  711 |         outputViolationCount: outputViolations.length,
  712 |         missingAccessibleNamesCount: missingNames.length,
  713 |         landingViolations,
  714 |         taskViolations,
  715 |         outputViolations,
  716 |         missingNames
  717 |       }
  718 |     });
  719 | 
  720 |     expect(missingNames, 'Interactive buttons/images missing accessible names').toEqual([]);
> 721 |     expect(landingViolations, 'Landing WCAG AA axe violations').toEqual([]);
      |                                                                 ^ Error: Landing WCAG AA axe violations
  722 |     expect(taskViolations, 'Task editor WCAG AA axe violations').toEqual([]);
  723 |     expect(outputViolations, 'Output page WCAG AA axe violations').toEqual([]);
  724 |   });
  725 | });
  726 | 
  727 | test.describe('Layer E: Performance & Memory Leak Guard', () => {
  728 |   test('12 MP fixture processing < 3000ms and 20 sequential uploads leak zero blob URLs', async ({ page }, testInfo) => {
  729 |     // Instrument URL.createObjectURL / URL.revokeObjectURL before app loads
  730 |     await page.addInitScript(() => {
  731 |       const created: string[] = [];
  732 |       const revoked: string[] = [];
  733 |       const active = new Set<string>();
  734 |       const origCreate = URL.createObjectURL.bind(URL);
  735 |       const origRevoke = URL.revokeObjectURL.bind(URL);
  736 | 
  737 |       (window as any).__blobTracker = {
  738 |         getStats: () => ({
  739 |           createdCount: created.length,
  740 |           revokedCount: revoked.length,
  741 |           activeCount: active.size,
  742 |           activeUrls: Array.from(active)
  743 |         })
  744 |       };
  745 | 
  746 |       URL.createObjectURL = (obj: Blob | MediaSource) => {
  747 |         const url = origCreate(obj);
  748 |         created.push(url);
  749 |         active.add(url);
  750 |         return url;
  751 |       };
  752 | 
  753 |       URL.revokeObjectURL = (url: string) => {
  754 |         revoked.push(url);
  755 |         active.delete(url);
  756 |         return origRevoke(url);
  757 |       };
  758 |     });
  759 | 
  760 |     await page.goto('/');
  761 |     await expect(page.locator('app-passport-upload-landing')).toBeVisible();
  762 | 
  763 |     // E1. 12 MP fixture processing time vs 3000ms threshold
  764 |     const t0 = Date.now();
  765 |     await uploadViaFileInput(page, 'perf-12mp-4000x3000.jpg');
  766 |     await waitForEditorPreviewReady(page);
  767 |     const processing12MpMs = Date.now() - t0;
  768 | 
  769 |     // E2. 20 sequential uploads
  770 |     for (let i = 0; i < 20; i++) {
  771 |       const fixture = i % 2 === 0 ? 'size-800x600.jpg' : 'color-rgb.jpg';
  772 |       await uploadViaFileInput(page, fixture);
  773 |       await waitForEditorPreviewReady(page);
  774 |     }
  775 | 
  776 |     const statsBeforeStartOver = await page.evaluate(() => (window as any).__blobTracker.getStats());
  777 | 
  778 |     // Navigate to Output page and Start Over -> should revoke all active blob URLs
  779 |     await page.locator('button.pp-cta-download').click();
  780 |     await expect(page.locator('.pp-downloaded-page')).toBeVisible();
  781 |     await page.locator('button:has-text("Start Over")').click();
  782 |     await expect(page.locator('app-passport-upload-landing')).toBeVisible();
  783 | 
  784 |     const statsAfterStartOver = await page.evaluate(() => (window as any).__blobTracker.getStats());
  785 | 
  786 |     await attachMetrics(testInfo, {
  787 |       performance: {
  788 |         processing12MpMs,
  789 |         thresholdMs: 3000,
  790 |         passed12MpThreshold: processing12MpMs < 3000,
  791 |         sequentialUploadsCount: 20,
  792 |         blobTrackerBeforeStartOver: statsBeforeStartOver,
  793 |         blobTrackerAfterStartOver: statsAfterStartOver
  794 |       }
  795 |     });
  796 | 
  797 |     expect(processing12MpMs, '12 MP photo processing time (ms)').toBeLessThan(3000);
  798 |     expect(statsBeforeStartOver.createdCount).toBeGreaterThanOrEqual(21);
  799 |     expect(statsBeforeStartOver.activeCount).toBeLessThanOrEqual(1);
  800 |     expect(statsAfterStartOver.activeCount).toBe(0);
  801 |   });
  802 | });
  803 | 
```