<!-- Джерело: https://github.com/erkamyaman/unslop-anything, коміт 64120db, MIT, © 2026 Erkam Yaman (LICENSE-unslop-anything). Змінено: вилучено розділ про детектор, бо скрипта ми не взяли, і посилання на performance.md. Ідентифікатори в [дужках] є назвами його правил -->
# The tells

Each tell names what to look for. Where the detector can see it in code, its rule id is in brackets. A tell without an id needs eyes on the running app or judgment about the product.

Check in this order. The order follows what users complain about, not what is easy to spot.

This catalog covers native and web. Section 3 is for native apps only; web apps and websites have their own floor and tells in [web.md](web.md).

## 1. User friction

Users complain about these far more than about how an app looks.

- Frequently used controls moved, removed, or buried in settings
- A familiar gesture given a new meaning
- Core tasks taking extra steps or hidden several screens deep
- AI features intercepting a core task, or taking the best spot on screen with no way to dismiss them. The sparkle button in the toolbar where search used to be. [`sparkle-icon`]
- Ads, promos, rating prompts, and popups that interrupt a task
- Upsell or destructive icons placed next to a common tap target
- Common actions out of thumb reach
- Controls that look right but do nothing, respond late, or trigger the wrong item
- Key actions clipped, overlapped, or unreachable on some screen sizes
- Read, unread, selected, or active states that are hard to tell apart, especially in dark mode
- Layouts that lose most of the screen to padding or chrome

## 2. Truthfulness

The app says something that is not so.

- Failed loads shown as empty states ("No orders yet" when the request failed)
- Totals computed from one page of results
- "Recent" lists that are not recent, "live" data that is cached
- Buttons that go somewhere other than their label says
- Stat tiles with invented or placeholder numbers [`invented-stat`]. Real data in a tile is not a tell.
- Social proof and speed claims nobody supplied: "Trusted by 10,000+ teams", "10x faster", logo walls, testimonials [`unverified-claim`]
- Placeholder people and content left in: faces from random-avatar services beside a quote, placeholder images, Lorem ipsum, John Doe, Acme Inc, `$123,456` [`placeholder-content`]
- Trust or privacy claims the code contradicts, such as "no tracking" beside an ad SDK
- Wrong or approximate logos

## 3. Website in a phone (native apps)

- Hamburger menu in place of tabs for the few top destinations [`drawer-nav`]
- Marketing hero, feature grid, or footer inside the app
- Breadcrumb navigation inside the app [`breadcrumbs-in-app`]
- Wide tables or hover-dependent controls [`hover-only`]
- Hand-built back buttons or navigation bars that lose native gestures [`back-gesture`]. Judge custom tab bars on hierarchy, labels, and pressed states, not on being custom.
- Centered modals for tasks that belong in a sheet or a pushed screen
- Tiny text links as the main way to act
- Long forms on one screen with no sensible field order or input types

## 4. Interaction and states

- No pressed state on tappable things
- Only the happy path: missing loading, empty, error, and offline states
- A spinner for everything, including content whose shape is known
- Keyboard covers the focused input [`keyboard-cover`], wrong keyboard type, no submit action on the keyboard, no easy way to dismiss it
- Content under the notch, home indicator, or system bars [`safe-area-off`]
- Swipe back or predictive back broken [`back-gesture`]
- Long lists without pull to refresh where freshness matters, or without virtualization [`unvirtualized-list`]
- Every element fading and sliding in on mount [`entrance-everywhere`], or animation that blocks input
- Motion by habit: transitions on every property [`transition-all`], cards that grow on hover [`hover-scale`], dots and badges that pulse or bounce forever [`decorative-pulse`]
- Width, height, position, or spacing animated, which lays the page out again on every frame [`animate-layout`]
- Stats that count up from zero when the page loads [`count-up`]. A number that animates from its old value to a new one while the user watches is fine.
- Haptics on everything, or none on moments that deserve confirmation
- Fixed heights or fixed text sizes that clip when the user enlarges text [`fixed-text-size`]

## 5. Looks generated: the old default

The 2023 look. Easy to spot, and most models have learned to avoid it unless told otherwise.

- Purple, indigo, or blue-to-pink gradients on heroes, buttons, or backgrounds [`slop-gradient`]
- The project template's color left as the theme: Flutter's `Colors.deepPurple` seed, Android Studio's `Purple40` [`template-theme`]
- Tailwind's indigo or violet (`#4f46e5`, `#7c3aed`, `bg-indigo-600`), or a color a few steps from it, as the accent: the `--primary` token, the buttons, the browser's theme color [`default-accent`]. If it really is the brand, record it under Brand in the chart.
- Gradient text [`gradient-text`], glow shadows [`glow-shadow`], decorative blobs [`decorative-blob`], glass on everything [`glass-everywhere`]
- Sparkle icons [`sparkle-icon`], or emoji standing in for icons [`emoji-icon`]
- Lucide's stock feature icons (`Zap`, `Rocket`, `Shield`, `TrendingUp`) at the default size and stroke, standing in for "a feature" [`default-lucide`]
- Cards inside cards [`nested-cards`]
- Pill badges on things that are not statuses, and "New", "Beta" or "Hot" badges written into the markup with nothing that ever turns them off [`static-badge`]
- "Unlock your potential" copy (see Copy below)

## 6. Looks generated: the new default

The look that replaced the purple one. It reads as tasteful and calm, and it is just as generic. A fix that lands here has swapped one template for another. Check every after screenshot against this list.

- Everything on white or off-white, every group in a rounded card with a 1px gray border and a soft shadow, one radius everywhere
- One blue or black accent, with nothing else in the palette carrying meaning
- An icon in a tinted rounded square at the start of every row [`icon-tile`]
- A thick colored stripe down one side of a card or panel, with a hairline or nothing on the other sides [`edge-stripe`]. A quote, a table cell, a focus ring, the current item in a menu, a timeline rail, an alert, a callout, a notice and a toast are not this tell.
- "01", "02", "03" over feature cards that are not steps [`decorative-numbering`]. Real steps a user follows in order keep their numbers, in an ordered list.
- A small colored dot beside labels that carries no status the user acts on [`status-dot`]. A dot that marks unread or online, has a text or shape backup, and is consistent across the app is a status, not a tell.
- Section headers like "Overview", "Quick actions", "Recent activity", in small gray caps or with letter spacing, whether the capitals come from a style or are typed in [`tracked-caps-label`]
- One word of a heading in the accent color, in italics, or on a highlight [`accent-word`]
- Meta joined with middle dots ("Design · 5 min · Tuesday"), and an arrow glued to every link and button label, typed ("Learn more →") or drawn by an icon (`Get started <ArrowRight />`) [`template-punctuation`]
- Large empty margins presented as calm, so the content a user came for gets less of the screen than the chrome
- Gray secondary text under every title, repeating it in other words
- A stat row of three numbers at the top of every main screen
- One font size and weight doing every job, or a web font replacing good system type for no brand reason, most often Inter loaded as the only font [`default-font`]
- Black (900) weight on headings and labels in app screens [`heavy-weight`]
- Identical spacing everywhere, so nothing is grouped, or spacing picked by eye off any grid (`mt-[13px]`, `gap-[7px]`) [`off-grid-spacing`]
- Corner radii and font weights picked one rule at a time (9, 10, 11, 12, 14px corners; 550, 650, 750 weights) instead of a few steps from a scale [`token-sprawl`]
- Centered text where a left-aligned list would read faster
- Low-contrast gray text on tinted backgrounds
- Filler captions, annotations, and callouts that add nothing
- Duplicate buttons doing the same job

The test for this section: cover the logo and the app name. Could this screen belong to a banking app, a fitness app, and a to-do app equally well? Then it is the default, however clean it looks.

## 7. Copy

- "Unlock your potential", "seamless", "effortless", "supercharge", "all in one place" [`buzzword-copy`]
- "Welcome back!" taking the best space on the screen [`welcome-back`]
- "Oops! Something went wrong" with no cause and no next step [`oops-error`]
- Subtitles that repeat the title
- Exclamation marks as personality
- Vague buttons such as "Submit" where a verb would say what happens [`vague-button`]
- Copy that narrates the interface: "Click the button below to get started", "Use the form above to reach us", "This chart shows..." [`narrated-ui`]
- Reassurance tucked under every button: "No credit card required", "Cancel anytime", "No spam, ever" [`reassurance-note`]. A real policy belongs where the user decides, with its terms.
- Slogans made of one-word sentences: "Plan. Track. Ship." [`staccato-slogan`]
- Em dashes (U+2014) joining phrases in short interface copy, where a period or a comma would do [`em-dash`]. A lone dash standing for an empty value is fine.

## 8. Performance

You can only suspect these from code.

- Lists that render every row up front [`unvirtualized-list`]
- Heavy work on launch, on the main thread, or in a scroll or typing path
- Full-size images decoded for thumbnails
- Lag while scrolling, typing, or switching tabs: needs profiling on a real device
