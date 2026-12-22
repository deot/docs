# @deot/docs ChangeLog

## v1.3.1

_2026-12-22_

### Bugfixes

- fix: adapt to helper 1.2, vc 1.4, and http 1.2.1 ([7ab65c2](https://github.com/deot/docs/commit/7ab65c21445773d9b060d3e6ec36a91bd54a2015))

## v1.3.0

_2026-12-05_

### Bugfixes

- fix(client): revalidate cross-origin resources without CORS-blocked validators ([691db70](https://github.com/deot/docs/commit/691db70f2fb7e85cf43f99079e347fd07c779f41))
- fix(client): resolve only Markdown body links, leaving page header and footer links to the router ([3694d6a](https://github.com/deot/docs/commit/3694d6ababb1e78ceeeabddb96916b760fee9624))
- fix(playground): ignore ResizeObserver loop notices in the local error bus ([9d70cef](https://github.com/deot/docs/commit/9d70cef17f6b18b8ad430b4dc98d2d9ec33c7c62))
- fix(playground): serve untransformed scripts from unpkg.com when esm.unpkg is selected ([aa78b6a](https://github.com/deot/docs/commit/aa78b6ac1a928fb3dc43140d0e35445f5c9f2773))
- fix(playground): write each highlight color once with light-dark() ([d2b9308](https://github.com/deot/docs/commit/d2b9308b5b950f163a014444942bf056d77c6a99))

### Features

- feat(client): integrate vc fully through @deot/vc/full ([88a673f](https://github.com/deot/docs/commit/88a673f9e0ebac1c49085489f97aec43d1a0062c))
- feat(client): open external Markdown links in a new tab ([1d1aeed](https://github.com/deot/docs/commit/1d1aeedf70f9852a332e4b4074ae4b56208975fc))
- feat(markdown): render GFM task lists as read-only checkboxes ([7afb386](https://github.com/deot/docs/commit/7afb3867171588dbfbba2bc3eb9dba9d72e7143e))
- feat(markdown): render GitHub alerts as tip and warning callouts ([115131b](https://github.com/deot/docs/commit/115131b62ccc705c8b5f6e433fd99a2a14e14c07))
- feat(markdown): render code blocks at parse time with titles and line marks ([3817fdc](https://github.com/deot/docs/commit/3817fdc6f1c18b8ed7df9c1f29f8a172f9ba42fd))
- feat(markdown): unify slugs and improve anchors, images and tables ([4c5c378](https://github.com/deot/docs/commit/4c5c3783110b0c8c9b2a9a9f0a1fa9ea41df1423))
- feat(playground): load vc legacy build with a pinned CDN range in sandbox ([3b5883a](https://github.com/deot/docs/commit/3b5883a88ed3aa7dfe1d4e8fc538bcc9f5dba9b8))

### Updates

- perf(client): cut repeated work in resource cache, planner and search ([8690c98](https://github.com/deot/docs/commit/8690c985451cc931dedae2828fceab0a91c2a0c3))
- perf(client): fetch each Markdown URL once across locales ([453bbba](https://github.com/deot/docs/commit/453bbba89f45619a55396f9145b2e17df963430f))
- perf(client): lazy-load built-in tool pages ([ff7b207](https://github.com/deot/docs/commit/ff7b207fdad819ca219d820e065f7528e739fdac))
- refactor(markdown): share heading and scroll-host logic with the client outline ([b81b3fb](https://github.com/deot/docs/commit/b81b3fb8a33eb02d05f0a078406a05d9ac7e58f2))
- refactor(markdown): mount tabs, playgrounds and code blocks from one app ([370ec2a](https://github.com/deot/docs/commit/370ec2a43705658af9ad414369566fcd00951279))
- refactor(playground): share sandbox iframe tracking, header and stylesheet ref-counting ([f4b3f95](https://github.com/deot/docs/commit/f4b3f95f064f1fbb930211d048bd88609eaf724a))
- perf(playground): share executed modules and mount previews on demand ([5002902](https://github.com/deot/docs/commit/5002902523a90d728c9623ed1ff516daac55c16a))
- refactor(theme): share one code highlighter across playground and renderer ([da9208f](https://github.com/deot/docs/commit/da9208fff9f8097bc828251d6942c0ad783bfc57))
- perf(renderer): dedupe draggable/sortable frames and stop per-frame document serialization ([28c35c6](https://github.com/deot/docs/commit/28c35c6a10bbd55f55550c679964f070fd9feb77))
- chore(locale): force-publish `1.2.14` -> `1.3.0`

## v1.2.14

_2026-11-27_

### Updates

- chore(client): bump @deot/vc to 1.2.10 ([60ea798](https://github.com/deot/docs/commit/60ea798e5994f31eadfb2a85a43bfc703272adea))
- chore(theme): force-publish `1.2.13` -> `1.2.14`

## v1.2.13

_2026-11-26_

### Bugfixes

- fix(markdown): accept style in playground config without a warning ([c4570f0](https://github.com/deot/docs/commit/c4570f0e39085ae1a6c3e8c219aeafa9aca80dc5))
- fix(playground): run mobile handlers without waiting for height ([c0bfde4](https://github.com/deot/docs/commit/c0bfde4c1246dad53c6bee68361815d5ded2541b))
- fix(playground): run height examples in the iframe preview ([dc921fe](https://github.com/deot/docs/commit/dc921fe49eaea306f4ad08ff68a4772996553f07))

### Features

- feat(cli,dever,markdown,client): add doc check smoke test ([c5d4867](https://github.com/deot/docs/commit/c5d486771bd77a296b71181560d08fc2eaf120fc))
- feat(markdown,client): warn about ignored playground config ([12d0aaf](https://github.com/deot/docs/commit/12d0aafb8d82daf4359920aed83fbb7d3bf6cc0a))
- feat(markdown,client): add mobile-only playground site defaults ([30e3335](https://github.com/deot/docs/commit/30e33351e75b01634f8043d70ec99c4e2a813b90))
- feat(playground,markdown): contain overlays in local mobile previews ([2a83ef9](https://github.com/deot/docs/commit/2a83ef92c6bc734b6541305843d4d9430a60b1cb))
- feat(markdown,playground): configure preview variable links and value labels ([a9973b3](https://github.com/deot/docs/commit/a9973b3b5744ef158a1799e7f6c6dc4485ae3a65))
- feat(playground): show unhandled rejections and console errors in previews ([4008ba5](https://github.com/deot/docs/commit/4008ba5188f3658bf6dbc02a81534fd34658cbfb))
- feat(playground): keep mobile previews clear of the rounded frame ([84c8fbd](https://github.com/deot/docs/commit/84c8fbd1489af92098d09d05bbd97acbd9941428))
- feat(playground): fold overflow preview variables into one row ([9277dab](https://github.com/deot/docs/commit/9277dabbdc6b99f5c4ba8503cb3bad405f8a92e9))

### Updates

- chore(client): bump @deot/vc to 1.2.9 ([7dff762](https://github.com/deot/docs/commit/7dff7629c1354d7fed298aaa08f3ae4328d35d8e))
- chore(theme): force-publish `1.2.11` -> `1.2.13`

## v1.2.12

_2026-11-25_

### Features

- feat(locale,markdown,playground): cap mobile previews beside the source ([892f5a4](https://github.com/deot/docs/commit/892f5a4ebe7375958a5ca65d0c3735ea454a3946))

### Updates

- chore: bump @deot/vc to 1.2.7 ([9bfc485](https://github.com/deot/docs/commit/9bfc485c7d6bc7b09ea552b8a9fbd10c5e2a3deb))

## v1.2.11

_2026-11-02_

### Bugfixes

- fix(client): revalidate stale sources when GitHub imports move ([5a01404](https://github.com/deot/docs/commit/5a01404fc7bf47d833f76da9b5e5fd502111e32d))
- fix(playground): keep unscoped preview styles on child markup ([e50e1b9](https://github.com/deot/docs/commit/e50e1b9dc9e0534a37768c6c69b9da3e6c3d401a))

## v1.2.10

_2026-11-02_

### Updates

- chore: bump @deot/vc to 1.2.6 ([550a015](https://github.com/deot/docs/commit/550a015f997a607f703a5a680f51250fd4379215))

## v1.2.9

_2026-10-30_

### Updates

- chore(theme): force-publish `1.2.7` -> `1.2.8`

## v1.2.8

_2026-10-27_

### Updates

- chore: bump @deot/vc to 1.2.4 ([c43851c](https://github.com/deot/docs/commit/c43851c0318078739fe2b2b4a6e95b951d67adec))

## v1.2.7

_2026-10-20_

### Bugfixes

- fix(playground): isolate local Vue styles ([3d36bfb](https://github.com/deot/docs/commit/3d36bfbc0bf63e7ccab2a2889333e4e09c649783))

## v1.2.6

_2026-10-20_

### Updates

- style: unify semantic names and preserve visuals ([5484b5d](https://github.com/deot/docs/commit/5484b5d30c67a05377fe3e108a618aa6090775a6))

## v1.2.5

_2026-10-19_

### Bugfixes

- fix(renderer): preserve multiline text line breaks ([91abe08](https://github.com/deot/docs/commit/91abe08a74308016c313940f2f8c3ca632e67b43))

## v1.2.4

_2026-10-19_

### Features

- feat: add site colors and unify semantic tokens ([20e35f7](https://github.com/deot/docs/commit/20e35f75f2812e0188beb35f39c923e6e3c3cef0))

## v1.2.3

_2026-10-19_

### Bugfixes

- fix(client,playground): apply site styles to local previews ([a641db4](https://github.com/deot/docs/commit/a641db467e1cbb7c7ae01c980005b2ff64f6312b))

### Features

- feat(client): support configurable favicon with brand logo fallback ([fd6e84c](https://github.com/deot/docs/commit/fd6e84c75d420fe2edba5a9347379663fc78f8e9))

### Updates

- style(client): select shared footer styles by sidebar presence ([689c812](https://github.com/deot/docs/commit/689c8126c55c57e16cbd74673690693884ae581e))

## v1.2.2

_2026-10-17_

### Bugfixes

- fix(dever): serve installed docs packages in development ([19f90fb](https://github.com/deot/docs/commit/19f90fbb724ce16b74b22b3c40d5474fecf1d948))

## v1.2.1

_2026-10-17_

### Bugfixes

- fix(client): resolve parent directory source imports ([732b761](https://github.com/deot/docs/commit/732b76169557dc7e8c324eee23bd03cfb6927c69))

### Features

- feat(client): support configurable router history ([283fca1](https://github.com/deot/docs/commit/283fca195a1c7fa806f093b8aad07e91856fcbe6))
- feat(renderer,client): refine landing page presentation ([d2eeee1](https://github.com/deot/docs/commit/d2eeee16c999a956bf7b97376bc546d66b0d47d4))
- feat(renderer,locale): add configurable code showcase module ([5de58f9](https://github.com/deot/docs/commit/5de58f92efb982d5122c18dda816a087741d5cf0))

## v1.2.0

_2026-10-16_

### Bugfixes

- fix(playground): initialize process env for iframe JSX compilation ([73366ff](https://github.com/deot/docs/commit/73366ff8aa2ec787aa23d8dbfa2b38c715ed89e1))

### Updates

- refactor(client,dever,launch): use native bundle builds and simplify preview ([a66cdba](https://github.com/deot/docs/commit/a66cdbab638b37c771c49fd382f465db80824163))
- refactor(client,dever,launch): unify startup and local preview assets ([21af08a](https://github.com/deot/docs/commit/21af08a41078584f1bcb0ca41b1b643b93002447))
- refactor(playground): unify runtime ESM dependency loading ([66a6881](https://github.com/deot/docs/commit/66a6881f801cbb67970c8ade9cde4e6473c286fb))
- refactor(launch): select CDN in HTML and simplify startup ([a51a535](https://github.com/deot/docs/commit/a51a535c019df2729d521691399a352a9ac4fc83))
- chore(theme): force-publish `1.1.5` -> `1.2.0`

## v1.1.10

_2026-10-15_

### Bugfixes

- fix(launch,playground): use explicit UNPKG entries and retry failed CDNs ([43b2414](https://github.com/deot/docs/commit/43b24143e7aa375819816a31979eb26e30611beb))

## v1.1.9

_2026-10-15_

### Bugfixes

- fix(*): migrate VC background and border variables ([28f3c3c](https://github.com/deot/docs/commit/28f3c3c351d44e21f5e743aa6434612f303d0e10))

### Features

- feat: add cached CDN probing and unified loading ([42dbb72](https://github.com/deot/docs/commit/42dbb72986af00822e137c45140fd1605f86277e))
- feat(*): add markdown and raw editors ([eb7e7c0](https://github.com/deot/docs/commit/eb7e7c0547a46d1a7f1db4e0cfdd1f647c9bb44d))
- feat(*): add configurable remote previews and CDN fallback ([bc9bcb4](https://github.com/deot/docs/commit/bc9bcb4885b2e4f99f302f8b0cc8bd85bc5b76b1))
- feat(*): add page outline, layout chrome, and a document minimap ([da9d2ab](https://github.com/deot/docs/commit/da9d2ab07bc8620f3ba038939898748bbb5035e2))

### Updates

- chore(*): deps updated ([816a4b8](https://github.com/deot/docs/commit/816a4b8ac5d6e277618747acfa8b931b887d3f3d))
- chore(*): bump @deot/vc to 1.2.1 ([f18044d](https://github.com/deot/docs/commit/f18044d222a57f58cad9d410a02594183333ea5f))

## v1.1.8

_2026-10-14_

### Updates

- perf(playground): cache remote module preparation across previews ([f8442a1](https://github.com/deot/docs/commit/f8442a1a673e5a67047f5599f24b0f86ca0d12de))

## v1.1.7

_2026-10-13_

### Bugfixes

- fix: migrate VC background and border variables ([28f3c3c](https://github.com/deot/docs/commit/28f3c3c351d44e21f5e743aa6434612f303d0e10))
- fix(client,playground): preserve import maps and delegate local defaults ([6be18ac](https://github.com/deot/docs/commit/6be18ac7de71bd290f6836b31502e8d370ac59d3))
- fix(client): preserve preview module override precedence ([c47be16](https://github.com/deot/docs/commit/c47be16db455a10077b0b25f1e3641255b67ea44))
- fix(playground): honor local module overrides and preview Vue runtimes ([6655fd2](https://github.com/deot/docs/commit/6655fd2f07f43c22967c36608da6237d1f39aade))

### Features

- feat: add markdown and raw editors ([eb7e7c0](https://github.com/deot/docs/commit/eb7e7c0547a46d1a7f1db4e0cfdd1f647c9bb44d))

### Updates

- perf(client): optimize standalone preview loading ([810b8df](https://github.com/deot/docs/commit/810b8df375add41cce22fb5e4cbf21058de87676))

## v1.1.6

_2026-10-10_

### Bugfixes

- fix(client,dever,playground): keep Vue runtime consistent in CDN previews ([3699dea](https://github.com/deot/docs/commit/3699dea79b72691d13ffd6d6c663437418cafc1f))

### Updates

- chore: deps updated ([816a4b8](https://github.com/deot/docs/commit/816a4b8ac5d6e277618747acfa8b931b887d3f3d))

## v1.1.5

_2026-10-08_

### Features

- feat: add configurable remote previews and CDN fallback ([bc9bcb4](https://github.com/deot/docs/commit/bc9bcb4885b2e4f99f302f8b0cc8bd85bc5b76b1))

## v1.1.4

_2026-10-06_

### Bugfixes

- fix(markdown): keep default theme table headers on one line ([99b34b9](https://github.com/deot/docs/commit/99b34b9f60a3723b29e2861fc9fa4308ee3f7928))

### Features

- feat(dever): serve workspace source as playground modules in doc dev ([7c28f9c](https://github.com/deot/docs/commit/7c28f9c87c4de12b2f47ace5edb6eac03baedede))
- feat(playground,markdown): render playground previews in the host document ([dfd0625](https://github.com/deot/docs/commit/dfd0625793a02237ca1ffe05e36cc0f0b858aa0c))
- feat(playground): default direct rendering and allow vue import-map overrides ([cd90290](https://github.com/deot/docs/commit/cd902901d7141251d6c547d4a1b868e1cc53b4a6))

### Updates

- chore: bump @deot/vc to 1.2.1 ([f18044d](https://github.com/deot/docs/commit/f18044d222a57f58cad9d410a02594183333ea5f))

## v1.1.3

_2026-09-13_

### Features

- feat(playground): inject preview height service for overlays ([3245134](https://github.com/deot/docs/commit/3245134d71b60ce8a28cfef561533ba2a142ecb8))

## v1.1.2

_2026-09-10_

### Bugfixes

- fix(playground): scroll code preview with Scroller instead of native bars ([47f040f](https://github.com/deot/docs/commit/47f040fcf7d0cc95a74b5ce6d4248da6f26faa54))

### Features

- feat(playground,markdown): add previewScroller for iframe overflow ([cac26fd](https://github.com/deot/docs/commit/cac26fda72a244b9f90b2f90f86d4ab7e89d9085))

## v1.1.1

_2026-09-09_

### Bugfixes

- fix(dever,client): align SSE identity for shared docs paths ([c9262db](https://github.com/deot/docs/commit/c9262db553d971451c065a96341fdb10d4407c95))

### Features

- feat(markdown,client): add tabs container synced to ?tab= (:::tabs) ([0549eaf](https://github.com/deot/docs/commit/0549eafef3b7463bb18fce93adae46fd15c9a8ac))
- feat(client): add a site brand mark sized by height ([454155e](https://github.com/deot/docs/commit/454155eb5519b05d749b010ba06758677ceba296))

## v1.1.0

_2026-09-08_

### Features

- feat: add page outline, layout chrome, and a document minimap ([da9d2ab](https://github.com/deot/docs/commit/da9d2ab07bc8620f3ba038939898748bbb5035e2))
- feat(markdown,client): add default and traditional typography themes ([0db9826](https://github.com/deot/docs/commit/0db982685c12b2698fa94588bcec88694bcd7fcd))
- feat(playground,locale): restyle playground toolbar and preview cards ([22bfedf](https://github.com/deot/docs/commit/22bfedf72eb7f0f3b9e7e1c5b893154ffabc4be5))
- feat(playground,markdown): add runtime title with heading-style anchors ([830b294](https://github.com/deot/docs/commit/830b2943437dc6159d4544e551c521f9b02043a5))

### Updates

- refactor(playground,markdown): rename expand to expandable ([753e7e5](https://github.com/deot/docs/commit/753e7e57b6f903e73507eacb8cbb17fa0544ba6f))

## v1.0.10

_2026-09-04_

### Bugfixes

- fix(playground): keep editor tabs visible when files are large ([6861663](https://github.com/deot/docs/commit/68616631a9fa5ebbdd90eae7f1408da2a2f4ae70))

### Features

- feat(playground,locale): add a near-fullscreen popup preview ([c458835](https://github.com/deot/docs/commit/c458835b690c2988d2bbddd49eeb6ee38f203984))
- feat(playground,markdown): add opt-in preview height expand ([dcfbbb6](https://github.com/deot/docs/commit/dcfbbb65be763010766701914e35e7404751f352))

## v1.0.9

_2026-08-25_

### Features

- feat(playground,locale): add a runtime preview reload button ([8ece9bd](https://github.com/deot/docs/commit/8ece9bdd04d48bc39a0d40e629a93817c9850157))

### Updates

- style(markdown): refresh article typography and add a format sample ([38b981d](https://github.com/deot/docs/commit/38b981db16edc37cdb7033b7996954b3d4137350))

## v1.0.8

_2026-08-25_

### Features

- feat(playground,markdown): add configurable playground preview inset ([de1ae54](https://github.com/deot/docs/commit/de1ae54f4156bf4e91b7624a3b9a66a19d9fd00d))
- feat(playground): restyle chrome and constrain the floating editor ([78d3fe9](https://github.com/deot/docs/commit/78d3fe96d2b64c9037454c1b574519305a1d616d))

## v1.0.7

_2026-08-23_

### Features

- feat(client): replace $docs.home with routes['/'].content ([9639bef](https://github.com/deot/docs/commit/9639bef2a66891abfc88b327daa0522b5f66741a))
- feat(client,locale): add configurable header nav after search ([229ac56](https://github.com/deot/docs/commit/229ac569d0c315642bace2b357a59861a44fd52c))
- feat(client,locale): add a header shortcut to the configured repository ([2337c26](https://github.com/deot/docs/commit/2337c26b117af13842c3a9b6cdd4d0caf60a0249))
- feat(client,locale): merge header utilities into a tools dropdown ([cf350ed](https://github.com/deot/docs/commit/cf350ed34c96ddd8ee439c7f71af82fb24b1f65a))
- feat(client): restore stored deep links via @deot/docs:redirect ([4cbd3d9](https://github.com/deot/docs/commit/4cbd3d9f04ae66bd83ddaa47cdd0e61ac4c690f9))

## v1.0.6

_2026-08-22_

### Bugfixes

- fix(playground): wrap ESM Vue compiler without assigning readonly parse ([1c9111d](https://github.com/deot/docs/commit/1c9111d865071ad7d59f49ac9be12ccfd4fa47ad))

### Features

- feat(client): support configurable localized header brand ([e538c33](https://github.com/deot/docs/commit/e538c33da2638962a7a0d97aabbe472d4e3521b3))

## v1.0.5

_2026-08-22_

### Features

- feat(markdown): initial commit ([479fde5](https://github.com/deot/docs/commit/479fde5da200f6bad52df17af2e6f22c91d4ba96))
- feat(playground): initial commit ([cda00d2](https://github.com/deot/docs/commit/cda00d2fb1f8d4a93e861751f82ec41d37ee2162))

### Updates

- chore(theme): force-publish `1.0.0` -> `1.0.5`
