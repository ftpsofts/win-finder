# Graph Report - win-finder  (2026-12-19)

## Corpus Check
- Large corpus: 1374 files · ~192,809 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 1216 nodes · 2576 edges · 60 communities (51 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 30 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- React UI Shell & Modals
- Tauri AppState & Persistence
- Core Engine Watcher & ZIP
- IPC Client & Test Bridge
- Win32 Shell Bridge Sidecar
- Linux FS Fallback Adapter
- Core App NPM Dependencies
- Sidecar Crash Supervisor
- Vibrancy & Launch Arg Handler
- Shared FileEntry & FsError
- Theme SDK & Registry
- Windows Context Menu & Terminals
- FsProvider & Tauri Commands
- Tauri Bundle Configuration
- PDF Encryption & Unlock Tools
- File Icons Resolver & Aliases
- View Props & Plugin Interface
- Sidecar Plugin Manifest
- TypeScript Base Config
- Plugin SDK Types & CSP
- Plugin Host Loader
- Plugin SDK Package Metadata
- Architecture & SDK Docs
- Milestone Progress & Features
- Theme SDK Package Metadata
- Plugin Error Boundary
- Core App TSConfig Paths
- PRD Guardrails & Budgets
- Shared Types Package Metadata
- Virtual Folder Kinds
- File Icons Plugin Manifest
- Root Workspace Package Config
- Color Tags & MetadataStore
- FsErrorCode Taxonomy
- Entry HTML & Icon Notices
- Root Dev Dependencies
- Transfer Conflict Strategy
- Volume Info & Kinds
- Sidecar Protocol Docs
- Package TSConfig References
- EntryKind & MIME Inference
- Theme SDK TSConfig
- File Icons Plugin Entry
- Root Workspace Scripts
- Capability-Guarded Plugin Context
- PlatformTier & SystemInfo
- Shared Types TSConfig
- Tauri Default Capabilities
- Vitest DOM Setup
- UI Plugin Sandbox Docs
- Theme Token Contract Docs
- Directory Listing & Cancel
- Cargo Workspace Crates
- Playwright E2E Config
- Node Engine Constraints
- Plugin Lifecycle Hooks Docs
- Vitest Dependency

## God Nodes (most connected - your core abstractions)
1. `useAppStore` - 56 edges
2. `FileEntry` - 40 edges
3. `AppState` - 36 edges
4. `react` - 32 edges
5. `FsError` - 32 edges
6. `InMemoryTestBridge` - 29 edges
7. `App()` - 28 edges
8. `LinuxFsProvider` - 28 edges
9. `FsProvider` - 26 edges
10. `lucide-react` - 22 edges

## Surprising Connections (you probably didn't know these)
- `Material Icon Theme (v5.41.0)` --semantically_similar_to--> `Material Icon Theme`  [INFERRED] [semantically similar]
  plugins/file-icons/THIRD_PARTY_NOTICES.md → README.md
- `zip_extract_with_options()` --calls--> `next_keep_both_path()`  [INFERRED]
  apps/winfinder-core/src-tauri/src/engine.rs → packages/shared-types/src/lib.rs
- `WinFinder HTML Entry Point` --conceptually_related_to--> `apps/winfinder-core`  [INFERRED]
  apps/winfinder-core/index.html → README.md
- `is_same_or_descendant()` --calls--> `normalize_cache_path()`  [INFERRED]
  apps/winfinder-core/src-tauri/src/engine.rs → packages/shared-types/src/lib.rs
- `AppState` --references--> `FsProvider`  [EXTRACTED]
  apps/winfinder-core/src-tauri/src/lib.rs → packages/shared-types/src/lib.rs

## Import Cycles
- 2-file cycle: `apps/winfinder-core/src-tauri/src/engine.rs -> apps/winfinder-core/src-tauri/src/lib.rs -> apps/winfinder-core/src-tauri/src/engine.rs`
- 2-file cycle: `apps/winfinder-core/src-tauri/src/lib.rs -> apps/winfinder-core/src-tauri/src/plugin_protocol.rs -> apps/winfinder-core/src-tauri/src/lib.rs`
- 2-file cycle: `apps/winfinder-core/src-tauri/src/lib.rs -> apps/winfinder-core/src-tauri/src/sidecar.rs -> apps/winfinder-core/src-tauri/src/lib.rs`

## Hyperedges (group relationships)
- **Decoupled Core / Theme / Sidecar Architecture** — readme_winfinder_core, readme_macos_liquid_finder, docs_plugin_sdk_native_sidecar_plugin, docs_architecture_fs_provider [EXTRACTED 1.00]
- **Plugin Security & Capability Isolation Chain** — docs_architecture_wf_plugin_protocol, docs_plugin_sdk_sandbox_csp, docs_plugin_sdk_plugin_context, docs_architecture_tauri_v2_capabilities [EXTRACTED 1.00]
- **Atomic Theme Hot-Swap Contract** — docs_theme_sdk_manifest_schema, docs_theme_sdk_css_tokens, docs_theme_sdk_dom_attributes, docs_theme_sdk_hot_swap [EXTRACTED 1.00]

## Communities (60 total, 9 thin omitted)

### Community 0 - "React UI Shell & Modals"
Cohesion: 0.05
Nodes (89): App(), AboutModal(), ArchiveModal(), CompressPane(), submit(), ExtractPane(), LEVEL_PRESETS, BatchRenameModal() (+81 more)

### Community 1 - "Tauri AppState & Persistence"
Cohesion: 0.07
Nodes (44): PersistenceStore, AppState, wf_apply_vibrancy(), wf_cancel_request(), wf_copy(), wf_create_dir(), wf_create_file(), wf_delete_permanent() (+36 more)

### Community 2 - "Core Engine Watcher & ZIP"
Cohesion: 0.05
Nodes (23): debounced_watcher_batches_burst_writes(), DebouncedWatcher, enumeration_coordinator_cancels_previous_request(), EnumerationCoordinator, is_same_or_descendant(), lru_cache_evicts_when_budget_exceeded(), map_zip_read_err(), shared_lru_cache() (+15 more)

### Community 3 - "IPC Client & Test Bridge"
Cohesion: 0.06
Nodes (45): LaunchTarget, InMemoryTestBridge, makeEntry(), MockNode, testBridge, AppStoreState, basename(), detectSeparator() (+37 more)

### Community 4 - "Win32 Shell Bridge Sidecar"
Cohesion: 0.05
Nodes (29): dispatch_acl_summary(), dispatch_context_menu(), dispatch_empty_trash(), dispatch_invoke_context_menu(), dispatch_open_default(), dispatch_show_properties(), dispatch_thumbnail(), dispatch_trash() (+21 more)

### Community 5 - "Linux FS Fallback Adapter"
Cohesion: 0.07
Nodes (7): keep_both_path_generates_unique_name(), next_keep_both_path(), crud_copy_conflict_rename_and_delete(), LinuxFsProvider, query_disk_space(), read_attributes(), read_dir_filters_hidden_and_respects_cancellation()

### Community 6 - "Core App NPM Dependencies"
Cohesion: 0.06
Nodes (44): dependencies, @fontsource/inter@^5.3.2, @fontsource/jetbrains-mono@^5.3.1, @fontsource/plus-jakarta-sans@^5.3.1, framer-motion@^12.9.2, lucide-react@^0.503.0, react@^19.1.0, react-dom@^19.1.0 (+36 more)

### Community 7 - "Sidecar Crash Supervisor"
Cohesion: 0.07
Nodes (12): BACKOFF_DELAYS_MS, CIRCUIT_MAX_CRASHES, CIRCUIT_WINDOW, crash_tracker_backoff_and_circuit_breaker(), CrashTracker, SidecarState, CircuitOpen, Ready (+4 more)

### Community 8 - "Vibrancy & Launch Arg Handler"
Cohesion: 0.09
Nodes (28): apply_window_vibrancy(), detect_platform_tier(), is_windows_11(), decode_file_uri(), ignores_empty_and_unrelated_flags(), LaunchTarget, normalize_raw_target(), parse_launch_target() (+20 more)

### Community 9 - "Shared FileEntry & FsError"
Cohesion: 0.10
Nodes (9): FileAttributes, FileEntry, fs_error_serializes_camel_case(), FsError, FsProvider, NativeMenuItem, ThumbnailPayload, TrashFailure (+1 more)

### Community 10 - "Theme SDK & Registry"
Cohesion: 0.09
Nodes (26): loadRegisteredThemes(), RAW_THEMES, PlatformTier, ANIM_PRESETS, AnimationPreset, applyThemeToDocument(), ColorMode, CONTROLS_POSITIONS (+18 more)

### Community 11 - "Windows Context Menu & Terminals"
Cohesion: 0.15
Nodes (23): appends_target_when_no_placeholder_present(), clean_menu_label(), discover_verbs(), expand_env_vars(), expands_windows_folder_placeholder(), filters_missing_mui_and_guid_verb_labels(), find_executable(), get_native_context_menu() (+15 more)

### Community 12 - "FsProvider & Tauri Commands"
Cohesion: 0.09
Nodes (21): AclEntry, AclSummary, Bool, FsChangeEvent, JSONRPC_ACCESS_DENIED_CODE, JSONRPC_NOT_FOUND_CODE, JSONRPC_NOT_SUPPORTED_CODE, JSONRPC_PROTOCOL_VERSION (+13 more)

### Community 13 - "Tauri Bundle Configuration"
Cohesion: 0.07
Nodes (27): app, security, windows, withGlobalTauri, build, beforeBuildCommand, beforeDevCommand, devUrl (+19 more)

### Community 14 - "PDF Encryption & Unlock Tools"
Cohesion: 0.16
Nodes (9): make_sample_pdf(), map_pdf_err(), normalize_for_save(), pdf_decrypt_to_bytes(), pdf_encrypt_decrypt_and_remove_password_roundtrip(), pdf_info(), pdf_remove_password(), pdf_set_password() (+1 more)

### Community 15 - "File Icons Resolver & Aliases"
Cohesion: 0.17
Nodes (14): EXTRA_FILE_EXTENSIONS, EXTRA_FILE_NAMES, EXTRA_FOLDER_NAMES, FOLDER_GUESS_STOPWORDS, IconMapData, lookupFolderExact(), map, resolveFileIcon() (+6 more)

### Community 16 - "View Props & Plugin Interface"
Cohesion: 0.12
Nodes (10): FileIconProps, InlineRenameInputProps, ColumnViewProps, GalleryViewProps, ViewProps, FlatRow, ListViewProps, ContextMenuState (+2 more)

### Community 17 - "Sidecar Plugin Manifest"
Cohesion: 0.11
Nodes (17): apiVersion, author, capabilities, description, linux-x64, windows-x64, id, kind (+9 more)

### Community 18 - "TypeScript Base Config"
Cohesion: 0.11
Nodes (18): compilerOptions, declaration, declarationMap, esModuleInterop, exactOptionalPropertyTypes, isolatedModules, lib, module (+10 more)

### Community 19 - "Plugin SDK Types & CSP"
Cohesion: 0.14
Nodes (15): createBuiltinPluginRecords(), isRecord(), JsonRpcRequest, JsonRpcResponse, PLUGIN_CSP_HEADER, PluginCapability, PluginKind, PluginMenuContribution (+7 more)

### Community 20 - "Plugin Host Loader"
Cohesion: 0.19
Nodes (9): LoadedPluginRecord, MergedPluginMenuItem, PluginHostCallbacks, PluginContext, PluginManifest, PluginMenuItem, PluginNotifyOptions, QuickLookPreviewDescriptor (+1 more)

### Community 21 - "Plugin SDK Package Metadata"
Cohesion: 0.14
Nodes (14): dependencies, @winfinder/shared-types@0.1.4, exports, ./schema, @winfinder/shared-types, license, main, name (+6 more)

### Community 22 - "Architecture & SDK Docs"
Cohesion: 0.19
Nodes (14): Debounced Filesystem Watcher, E2E IPC Test Bridge, LRU Thumbnail Cache, Local Persistence & Atomic Write Store, System Architecture, Tauri v2 Capability Boundaries, Frontend Zustand Stores, @winfinder/plugin-sdk (+6 more)

### Community 23 - "Milestone Progress & Features"
Cohesion: 0.18
Nodes (12): Four Virtualized Views, Dual CI Workflows (GitHub & Forgejo), M1: Workspace, Core Engine & Cross-Platform FS, M2: macos-liquid-finder Theme & Window Chrome, M3: All 4 Virtualized Views & Finder Interactions, M4: Complete File Operations, Quick Look & Context Menus, M5: Extensibility Proof, Polish & CI, themes/minimal-test-theme (+4 more)

### Community 24 - "Theme SDK Package Metadata"
Cohesion: 0.17
Nodes (11): exports, ./schema, license, main, name, scripts, build, typecheck (+3 more)

### Community 25 - "Plugin Error Boundary"
Cohesion: 0.22
Nodes (5): PluginErrorBoundary, Props, State, @testing-library/react@^16.3.0, @testing-library/react

### Community 26 - "Core App TSConfig Paths"
Cohesion: 0.18
Nodes (10): compilerOptions, jsx, noEmit, paths, types, extends, include, @plugins/* (+2 more)

### Community 27 - "PRD Guardrails & Budgets"
Cohesion: 0.20
Nodes (8): Frameless Window Chrome Strategy, About / Credits / Sponsor Modal, Product Requirements Document (PRD), Configurable Keymap Presets, v1.0 Out of Scope, Performance Budgets, Platform Parity Rules (Win11 / Win10 / Linux), Milestone Quality Gates (M1–M5)

### Community 28 - "Shared Types Package Metadata"
Cohesion: 0.18
Nodes (10): exports, license, main, name, scripts, build, typecheck, type (+2 more)

### Community 29 - "Virtual Folder Kinds"
Cohesion: 0.18
Nodes (10): VirtualFolder, VirtualFolderKind, Desktop, Documents, Downloads, Home, Pictures, RecycleBin (+2 more)

### Community 30 - "File Icons Plugin Manifest"
Cohesion: 0.18
Nodes (10): apiVersion, author, capabilities, description, entry, id, kind, license (+2 more)

### Community 31 - "Root Workspace Package Config"
Cohesion: 0.20
Nodes (9): author, description, typescript@^5.8.3, license, name, private, version, workspaces (+1 more)

### Community 32 - "Color Tags & MetadataStore"
Cohesion: 0.20
Nodes (10): ColorTag, Blue, Gray, Green, Orange, Purple, Red, Yellow (+2 more)

### Community 33 - "FsErrorCode Taxonomy"
Cohesion: 0.20
Nodes (10): FsErrorCode, AccessDenied, AlreadyExists, Cancelled, Conflict, InvalidPath, IoError, NotFound (+2 more)

### Community 34 - "Entry HTML & Icon Notices"
Cohesion: 0.22
Nodes (9): WinFinder HTML Entry Point, Root DOM Mount (#root), file-icons Third-Party Notices, Material Icon Theme (v5.41.0), plugins/file-icons, Material Icon Theme, 3rd-party App & Launch Arg Support, apps/winfinder-core (+1 more)

### Community 35 - "Root Dev Dependencies"
Cohesion: 0.22
Nodes (9): devDependencies, jsdom@^26.1.0, @types/node@^22.15.0, @types/react@^19.1.2, @types/react-dom@^19.1.2, jsdom, @types/node, @types/react (+1 more)

### Community 36 - "Transfer Conflict Strategy"
Cohesion: 0.22
Nodes (7): ConflictStrategy, Ask, KeepBoth, Replace, Skip, default_zip_conflict(), ZipExtractOptions

### Community 37 - "Volume Info & Kinds"
Cohesion: 0.22
Nodes (8): VolumeInfo, VolumeKind, Fixed, Network, Optical, Removable, Unknown, Wsl

### Community 38 - "Sidecar Protocol Docs"
Cohesion: 0.29
Nodes (7): FsError Taxonomy, FsProvider Trait, JSON-RPC 2.0 Sidecar Protocol, Native Sidecar Plugin (kind: native-sidecar), SidecarSupervisor Crash-Recovery Contract, plugins/linux-fs-fallback, plugins/win32-shell-bridge

### Community 39 - "Package TSConfig References"
Cohesion: 0.25
Nodes (7): compilerOptions, composite, outDir, rootDir, extends, include, references

### Community 40 - "EntryKind & MIME Inference"
Cohesion: 0.25
Nodes (8): EntryKind, Directory, File, Junction, Symlink, Virtual, infer_mime_hint(), mime_hint_handles_directories_and_extensions()

### Community 41 - "Theme SDK TSConfig"
Cohesion: 0.25
Nodes (6): compilerOptions, composite, outDir, rootDir, extends, include

### Community 42 - "File Icons Plugin Entry"
Cohesion: 0.29
Nodes (7): fileIconsManifest, fileIconsPlugin, getIconPackStats(), ICON_URLS, SVG_MODULES, getRawIconMapStats(), ResolveIconOptions

### Community 43 - "Root Workspace Scripts"
Cohesion: 0.29
Nodes (7): scripts, build, lint:no-hardcoded-theme, test, test:e2e, test:watch, typecheck

### Community 45 - "PlatformTier & SystemInfo"
Cohesion: 0.29
Nodes (6): PlatformTier, Linux, Win10, Win11, ProviderCapabilities, SystemInfo

### Community 46 - "Shared Types TSConfig"
Cohesion: 0.29
Nodes (6): compilerOptions, composite, outDir, rootDir, extends, include

### Community 47 - "Tauri Default Capabilities"
Cohesion: 0.33
Nodes (5): description, identifier, permissions, $schema, windows

### Community 49 - "UI Plugin Sandbox Docs"
Cohesion: 0.40
Nodes (4): wf-plugin:// Custom Protocol, manifest.json JSON Schema, plugins/sample-hello-plugin, JS/TS UI Plugin (kind: ui)

### Community 50 - "Theme Token Contract Docs"
Cohesion: 0.67
Nodes (4): --wf-* CSS Token Contract, Host-Theme DOM Attribute Contract, Live Theme Hot-Swap & Validation, theme.json JSON Schema

### Community 52 - "Cargo Workspace Crates"
Cohesion: 0.67
Nodes (4): linux-fs-fallback, win32-shell-bridge, winfinder-core, winfinder-shared-types

### Community 54 - "Node Engine Constraints"
Cohesion: 0.67
Nodes (3): engines, node, npm

## Knowledge Gaps
- **70 isolated node(s):** `Stopped`, `Starting`, `Ready`, `Restarting`, `CircuitOpen` (+65 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 434 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `FsProvider` connect `Shared FileEntry & FsError` to `Tauri AppState & Persistence`, `Transfer Conflict Strategy`, `Volume Info & Kinds`, `Linux FS Fallback Adapter`, `FsProvider & Tauri Commands`, `PlatformTier & SystemInfo`, `Directory Listing & Cancel`, `Virtual Folder Kinds`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `Stopped`, `Starting`, `Ready` to the rest of the system?**
  _70 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `React UI Shell & Modals` be split into smaller, more focused modules?**
  _Cohesion score 0.05298926425686989 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `Vitest Dependency` to `React UI Shell & Modals`, `Core App NPM Dependencies`, `Theme SDK & Registry`, `File Icons Resolver & Aliases`, `Plugin SDK Types & CSP`, `Plugin Error Boundary`, `Root Workspace Package Config`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `Tauri AppState & Persistence` be split into smaller, more focused modules?**
  _Cohesion score 0.06582278481012659 - nodes in this community are weakly interconnected._
- **Why does `FileEntry` connect `View Props & Plugin Interface` to `React UI Shell & Modals`, `IPC Client & Test Bridge`, `File Icons Plugin Entry`, `File Icons Resolver & Aliases`, `Plugin SDK Types & CSP`, `Plugin Host Loader`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `Core Engine Watcher & ZIP` be split into smaller, more focused modules?**
  _Cohesion score 0.05405405405405406 - nodes in this community are weakly interconnected._