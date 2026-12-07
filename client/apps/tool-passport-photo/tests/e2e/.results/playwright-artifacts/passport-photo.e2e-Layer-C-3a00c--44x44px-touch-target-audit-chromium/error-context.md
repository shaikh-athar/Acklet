# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: passport-photo.e2e.spec.ts >> Layer C: E2E User Flows >> (9) Mobile layout (375x667) -> preview sits above controls, zero horizontal overflow, 44x44px touch target audit
- Location: passport-photo.e2e.spec.ts:511:3

# Error details

```
Error: Mobile controls below 44x44px touch target: [{"screen":"landing","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"landing","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"landing","tag":"button","label":"More photo upload sources","className":"pp-hero-select-chevron","width":42,"height":48},{"screen":"landing","tag":"button","label":"India Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"US Passport / Visa","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"UK Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"Schengen Visa","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"Canada Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"India PAN / Form","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"task","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"task","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"task","tag":"button","label":"Replace uploaded photo","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-sm pp-btn pp-replace-btn","width":109.4,"height":24},{"screen":"task","tag":"input","label":"pp-preset-search","className":"pp-search-input no-focus-ring ng-untouched ng-pristine ng-valid","width":264,"height":34},{"screen":"task","tag":"button","label":"Resize crop frame from top-left corner","className":"crop-handle handle-nw","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from top-right corner","className":"crop-handle handle-ne","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from bottom-left corner","className":"crop-handle handle-sw","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from bottom-right corner","className":"crop-handle handle-se","width":28,"height":28},{"screen":"task","tag":"button","label":"Zoom out","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":16,"height":16},{"screen":"task","tag":"input","label":"Zoom level","className":"pp-zoom-slider ng-untouched ng-pristine ng-valid","width":96,"height":6},{"screen":"task","tag":"button","label":"Zoom in","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":16,"height":16},{"screen":"task","tag":"button","label":"Rotate left 90 degrees","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn","width":15,"height":15},{"screen":"task","tag":"button","label":"Rotate right 90 degrees","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":15,"height":15},{"screen":"task","tag":"button","label":"Toggle face alignment guide","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn pp-face-guide-btn is-enabled","width":27,"height":15},{"screen":"task","tag":"button","label":"Reset crop and rotation","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-sm pp-btn","width":62.8,"height":24},{"screen":"task","tag":"button","label":"Details","className":"pp-toggle-btn","width":311,"height":37.5},{"screen":"task","tag":"input","label":"pp-max-kb","className":"spartan-input file:text-foreground placeholder:text-muted-foreground w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 pp-input ng-untouched ng-pristine ng-valid","width":311,"height":36},{"screen":"task","tag":"button","label":"Advanced","className":"pp-toggle-btn","width":311,"height":37.5},{"screen":"task","tag":"button","label":"Next","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-default pp-btn pp-cta-download","width":313,"height":24},{"screen":"output","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"output","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"output","tag":"button","label":"Click to rename output file","className":"pp-rename-trigger","width":317.1,"height":34.3},{"screen":"output","tag":"button","label":"Download","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-lg pp-btn","width":96.2,"height":24},{"screen":"output","tag":"button","label":"Back to Editor","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-lg pp-btn","width":123.6,"height":24},{"screen":"output","tag":"button","label":"Start Over","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-lg pp-btn","width":96.9,"height":24}]

expect(received).toEqual(expected) // deep equality

- Expected  -   1
+ Received  + 274

- Array []
+ Array [
+   Object {
+     "className": "ts-skip-to-content",
+     "height": 35.5,
+     "label": "Skip to content",
+     "screen": "landing",
+     "tag": "a",
+     "width": 125.9,
+   },
+   Object {
+     "className": "ts-theme-btn",
+     "height": 40,
+     "label": "Switch to light theme",
+     "screen": "landing",
+     "tag": "button",
+     "width": 40,
+   },
+   Object {
+     "className": "pp-hero-select-chevron",
+     "height": 48,
+     "label": "More photo upload sources",
+     "screen": "landing",
+     "tag": "button",
+     "width": 42,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "India Passport",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "US Passport / Visa",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "UK Passport",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "Schengen Visa",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "Canada Passport",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "pp-popular-chip",
+     "height": 36,
+     "label": "India PAN / Form",
+     "screen": "landing",
+     "tag": "button",
+     "width": 149.5,
+   },
+   Object {
+     "className": "ts-skip-to-content",
+     "height": 35.5,
+     "label": "Skip to content",
+     "screen": "task",
+     "tag": "a",
+     "width": 125.9,
+   },
+   Object {
+     "className": "ts-theme-btn",
+     "height": 40,
+     "label": "Switch to light theme",
+     "screen": "task",
+     "tag": "button",
+     "width": 40,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-sm pp-btn pp-replace-btn",
+     "height": 24,
+     "label": "Replace uploaded photo",
+     "screen": "task",
+     "tag": "button",
+     "width": 109.4,
+   },
+   Object {
+     "className": "pp-search-input no-focus-ring ng-untouched ng-pristine ng-valid",
+     "height": 34,
+     "label": "pp-preset-search",
+     "screen": "task",
+     "tag": "input",
+     "width": 264,
+   },
+   Object {
+     "className": "crop-handle handle-nw",
+     "height": 28,
+     "label": "Resize crop frame from top-left corner",
+     "screen": "task",
+     "tag": "button",
+     "width": 28,
+   },
+   Object {
+     "className": "crop-handle handle-ne",
+     "height": 28,
+     "label": "Resize crop frame from top-right corner",
+     "screen": "task",
+     "tag": "button",
+     "width": 28,
+   },
+   Object {
+     "className": "crop-handle handle-sw",
+     "height": 28,
+     "label": "Resize crop frame from bottom-left corner",
+     "screen": "task",
+     "tag": "button",
+     "width": 28,
+   },
+   Object {
+     "className": "crop-handle handle-se",
+     "height": 28,
+     "label": "Resize crop frame from bottom-right corner",
+     "screen": "task",
+     "tag": "button",
+     "width": 28,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn",
+     "height": 16,
+     "label": "Zoom out",
+     "screen": "task",
+     "tag": "button",
+     "width": 16,
+   },
+   Object {
+     "className": "pp-zoom-slider ng-untouched ng-pristine ng-valid",
+     "height": 6,
+     "label": "Zoom level",
+     "screen": "task",
+     "tag": "input",
+     "width": 96,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn",
+     "height": 16,
+     "label": "Zoom in",
+     "screen": "task",
+     "tag": "button",
+     "width": 16,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn",
+     "height": 15,
+     "label": "Rotate left 90 degrees",
+     "screen": "task",
+     "tag": "button",
+     "width": 15,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-icon-sm pp-btn pp-icon-only-btn",
+     "height": 15,
+     "label": "Rotate right 90 degrees",
+     "screen": "task",
+     "tag": "button",
+     "width": 15,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn pp-face-guide-btn is-enabled",
+     "height": 15,
+     "label": "Toggle face alignment guide",
+     "screen": "task",
+     "tag": "button",
+     "width": 27,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-sm pp-btn",
+     "height": 24,
+     "label": "Reset crop and rotation",
+     "screen": "task",
+     "tag": "button",
+     "width": 62.8,
+   },
+   Object {
+     "className": "pp-toggle-btn",
+     "height": 37.5,
+     "label": "Details",
+     "screen": "task",
+     "tag": "button",
+     "width": 311,
+   },
+   Object {
+     "className": "spartan-input file:text-foreground placeholder:text-muted-foreground w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 pp-input ng-untouched ng-pristine ng-valid",
+     "height": 36,
+     "label": "pp-max-kb",
+     "screen": "task",
+     "tag": "input",
+     "width": 311,
+   },
+   Object {
+     "className": "pp-toggle-btn",
+     "height": 37.5,
+     "label": "Advanced",
+     "screen": "task",
+     "tag": "button",
+     "width": 311,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-default pp-btn pp-cta-download",
+     "height": 24,
+     "label": "Next",
+     "screen": "task",
+     "tag": "button",
+     "width": 313,
+   },
+   Object {
+     "className": "ts-skip-to-content",
+     "height": 35.5,
+     "label": "Skip to content",
+     "screen": "output",
+     "tag": "a",
+     "width": 125.9,
+   },
+   Object {
+     "className": "ts-theme-btn",
+     "height": 40,
+     "label": "Switch to light theme",
+     "screen": "output",
+     "tag": "button",
+     "width": 40,
+   },
+   Object {
+     "className": "pp-rename-trigger",
+     "height": 34.3,
+     "label": "Click to rename output file",
+     "screen": "output",
+     "tag": "button",
+     "width": 317.1,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-lg pp-btn",
+     "height": 24,
+     "label": "Download",
+     "screen": "output",
+     "tag": "button",
+     "width": 96.2,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-lg pp-btn",
+     "height": 24,
+     "label": "Back to Editor",
+     "screen": "output",
+     "tag": "button",
+     "width": 123.6,
+   },
+   Object {
+     "className": "spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-lg pp-btn",
+     "height": 24,
+     "label": "Start Over",
+     "screen": "output",
+     "tag": "button",
+     "width": 96.9,
+   },
+ ]
```

# Page snapshot

```yaml
- generic [ref=e4]:
  - link "Skip to content" [ref=e5] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=e6]:
    - banner [ref=e9]:
      - 'generic "Current tool: Passport Photo" [ref=e11]': Passport Photo
      - generic [ref=e13]:
        - button "Copy link to tool" [ref=e14] [cursor=pointer]
        - button "Add to favorites" [ref=e20] [cursor=pointer]
        - button "Switch to light theme" [ref=e25] [cursor=pointer]
        - button "Navigation menu" [ref=e27] [cursor=pointer]
    - main [ref=e36]:
      - heading "Passport & ID Photo Resizer" [level=1] [ref=e37]
      - generic [ref=e43]:
        - button "Choose a passport photo to upload" [ref=e44]
        - region "Final photo output" [ref=e45]:
          - generic [ref=e46]:
            - generic [ref=e47]: Ready to download
            - heading "Your photo is ready" [level=2] [ref=e54]
            - button "Click to rename output file" [ref=e56] [cursor=pointer]:
              - generic [ref=e57]: size-800x600-india-passport-413x413.jpg
          - img "Final India Passport photo, 413 by 413 pixels" [ref=e64]
          - generic [ref=e65]:
            - generic [ref=e66]: India Passport
            - generic [ref=e67]: 413 × 413 px
            - generic [ref=e68]: 300 DPI
            - generic [ref=e69]: 8.2 KB
            - generic [ref=e70]: jpg
          - generic [ref=e71]:
            - button "Download" [ref=e72]
            - button "Back to Editor" [ref=e79]
            - button "Start Over" [ref=e85]
```

# Test source

```ts
  522 |       return page.evaluate((screen) => {
  523 |         const els = Array.from(
  524 |           document.querySelectorAll('button, a[href], input:not(.sr-only), select, [role="button"], [role="radio"], [role="menuitem"]')
  525 |         ) as HTMLElement[];
  526 |         const failures: Array<{
  527 |           screen: string;
  528 |           tag: string;
  529 |           label: string;
  530 |           className: string;
  531 |           width: number;
  532 |           height: number;
  533 |         }> = [];
  534 |         let totalChecked = 0;
  535 | 
  536 |         for (const el of els) {
  537 |           const style = window.getComputedStyle(el);
  538 |           if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
  539 |           if (el.closest('[aria-hidden="true"]') || el.closest('[inert]')) continue;
  540 |           const rect = el.getBoundingClientRect();
  541 |           if (rect.width <= 0 || rect.height <= 0) continue;
  542 | 
  543 |           totalChecked++;
  544 |           if (rect.width < 43.5 || rect.height < 43.5) {
  545 |             const label =
  546 |               el.getAttribute('aria-label') ||
  547 |               el.innerText?.trim().replace(/\s+/g, ' ') ||
  548 |               el.id ||
  549 |               el.tagName;
  550 |             failures.push({
  551 |               screen,
  552 |               tag: el.tagName.toLowerCase(),
  553 |               label,
  554 |               className: typeof el.className === 'string' ? el.className : '',
  555 |               width: Math.round(rect.width * 10) / 10,
  556 |               height: Math.round(rect.height * 10) / 10
  557 |             });
  558 |           }
  559 |         }
  560 |         return { totalChecked, failures };
  561 |       }, screenName);
  562 |     };
  563 | 
  564 |     const landingTargets = await auditTouchTargets('landing');
  565 | 
  566 |     await uploadViaFileInput(page, 'size-800x600.jpg');
  567 |     await waitForEditorPreviewReady(page);
  568 | 
  569 |     const taskOverflow = await page.evaluate(() => ({
  570 |       scrollWidth: document.documentElement.scrollWidth,
  571 |       clientWidth: document.documentElement.clientWidth
  572 |     }));
  573 | 
  574 |     const centerBox = await page.locator('.pp-panel-center').boundingBox();
  575 |     const leftBox = await page.locator('.pp-panel-left').boundingBox();
  576 |     const rightBox = await page.locator('.pp-panel-right').boundingBox();
  577 |     const taskTargets = await auditTouchTargets('task');
  578 | 
  579 |     await page.locator('button.pp-cta-download').click();
  580 |     await expect(page.locator('.pp-downloaded-page')).toBeVisible();
  581 |     const outputOverflow = await page.evaluate(() => ({
  582 |       scrollWidth: document.documentElement.scrollWidth,
  583 |       clientWidth: document.documentElement.clientWidth
  584 |     }));
  585 |     const outputTargets = await auditTouchTargets('output');
  586 | 
  587 |     const allTargetFailures = [
  588 |       ...landingTargets.failures,
  589 |       ...taskTargets.failures,
  590 |       ...outputTargets.failures
  591 |     ];
  592 | 
  593 |     await attachMetrics(testInfo, {
  594 |       mobileLayout: {
  595 |         viewport: { width: 375, height: 667 },
  596 |         overflow: { landing: landingOverflow, task: taskOverflow, output: outputOverflow },
  597 |         panelTopY: {
  598 |           centerPreview: centerBox?.y ?? null,
  599 |           leftControls: leftBox?.y ?? null,
  600 |           rightOutput: rightBox?.y ?? null
  601 |         },
  602 |         touchTargetsChecked:
  603 |           landingTargets.totalChecked + taskTargets.totalChecked + outputTargets.totalChecked,
  604 |         touchTargetFailureCount: allTargetFailures.length,
  605 |         touchTargetFailures: allTargetFailures
  606 |       }
  607 |     });
  608 | 
  609 |     expect(landingOverflow.scrollWidth, 'Landing mobile horizontal overflow').toBeLessThanOrEqual(landingOverflow.clientWidth);
  610 |     expect(taskOverflow.scrollWidth, 'Task mobile horizontal overflow').toBeLessThanOrEqual(taskOverflow.clientWidth);
  611 |     expect(outputOverflow.scrollWidth, 'Output mobile horizontal overflow').toBeLessThanOrEqual(outputOverflow.clientWidth);
  612 | 
  613 |     expect(centerBox).not.toBeNull();
  614 |     expect(leftBox).not.toBeNull();
  615 |     expect(rightBox).not.toBeNull();
  616 |     expect(centerBox!.y).toBeLessThan(leftBox!.y);
  617 |     expect(centerBox!.y).toBeLessThan(rightBox!.y);
  618 | 
  619 |     expect(
  620 |       allTargetFailures,
  621 |       `Mobile controls below 44x44px touch target: ${JSON.stringify(allTargetFailures)}`
> 622 |     ).toEqual([]);
      |       ^ Error: Mobile controls below 44x44px touch target: [{"screen":"landing","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"landing","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"landing","tag":"button","label":"More photo upload sources","className":"pp-hero-select-chevron","width":42,"height":48},{"screen":"landing","tag":"button","label":"India Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"US Passport / Visa","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"UK Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"Schengen Visa","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"Canada Passport","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"landing","tag":"button","label":"India PAN / Form","className":"pp-popular-chip","width":149.5,"height":36},{"screen":"task","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"task","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"task","tag":"button","label":"Replace uploaded photo","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-sm pp-btn pp-replace-btn","width":109.4,"height":24},{"screen":"task","tag":"input","label":"pp-preset-search","className":"pp-search-input no-focus-ring ng-untouched ng-pristine ng-valid","width":264,"height":34},{"screen":"task","tag":"button","label":"Resize crop frame from top-left corner","className":"crop-handle handle-nw","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from top-right corner","className":"crop-handle handle-ne","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from bottom-left corner","className":"crop-handle handle-sw","width":28,"height":28},{"screen":"task","tag":"button","label":"Resize crop frame from bottom-right corner","className":"crop-handle handle-se","width":28,"height":28},{"screen":"task","tag":"button","label":"Zoom out","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":16,"height":16},{"screen":"task","tag":"input","label":"Zoom level","className":"pp-zoom-slider ng-untouched ng-pristine ng-valid","width":96,"height":6},{"screen":"task","tag":"button","label":"Zoom in","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":16,"height":16},{"screen":"task","tag":"button","label":"Rotate left 90 degrees","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn","width":15,"height":15},{"screen":"task","tag":"button","label":"Rotate right 90 degrees","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-icon-sm pp-btn pp-icon-only-btn","width":15,"height":15},{"screen":"task","tag":"button","label":"Toggle face alignment guide","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-sm pp-btn pp-face-guide-btn is-enabled","width":27,"height":15},{"screen":"task","tag":"button","label":"Reset crop and rotation","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-sm pp-btn","width":62.8,"height":24},{"screen":"task","tag":"button","label":"Details","className":"pp-toggle-btn","width":311,"height":37.5},{"screen":"task","tag":"input","label":"pp-max-kb","className":"spartan-input file:text-foreground placeholder:text-muted-foreground w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 pp-input ng-untouched ng-pristine ng-valid","width":311,"height":36},{"screen":"task","tag":"button","label":"Advanced","className":"pp-toggle-btn","width":311,"height":37.5},{"screen":"task","tag":"button","label":"Next","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-default pp-btn pp-cta-download","width":313,"height":24},{"screen":"output","tag":"a","label":"Skip to content","className":"ts-skip-to-content","width":125.9,"height":35.5},{"screen":"output","tag":"button","label":"Switch to light theme","className":"ts-theme-btn","width":40,"height":40},{"screen":"output","tag":"button","label":"Click to rename output file","className":"pp-rename-trigger","width":317.1,"height":34.3},{"screen":"output","tag":"button","label":"Download","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-default spartan-button-size-lg pp-btn","width":96.2,"height":24},{"screen":"output","tag":"button","label":"Back to Editor","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-outline spartan-button-size-lg pp-btn","width":123.6,"height":24},{"screen":"output","tag":"button","label":"Start Over","className":"spartan-button group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_ng-icon]:pointer-events-none [&_ng-icon]:shrink-0 spartan-button-variant-ghost spartan-button-size-lg pp-btn","width":96.9,"height":24}]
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
  721 |     expect(landingViolations, 'Landing WCAG AA axe violations').toEqual([]);
  722 |     expect(taskViolations, 'Task editor WCAG AA axe violations').toEqual([]);
```