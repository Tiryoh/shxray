import type { Locale } from "@shxray/analyze";

export const SITE_LOCALES: readonly Locale[] = ["en", "ja"];

export interface PortalCopy {
  meta: {
    title: string;
    description: string;
  };
  nav: {
    skip: string;
    workbench: string;
    install: string;
    reference: string;
    switchAltLabel: string;
    switchAltHref: string;
    langSuggestLabel: string;
    langSuggestDismiss: string;
  };
  hero: {
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    copy: string;
    copied: string;
    statusStatic: string;
    reportHeading: string;
    linesUnit: string;
  };
  platforms: {
    heading: string;
    lead: string;
    rows: Array<{ label: string; value: string; code?: string }>;
  };
  mapping: {
    heading: string;
    lead: string;
    leftTitle: string;
    tabDefault: string;
    tabJson: string;
  };
  workbench: {
    heading: string;
    lead: string;
    loadFile: string;
    dropHint: string;
    noAutoFetchNote: {
      before: string;
      command: string;
      after: string;
    };
    shellLabel: string;
    langLabel: string;
    sourceLabel: string;
    tabs: {
      summary: string;
      details: string;
      json: string;
      terminal: string;
    };
    statusReady: string;
    statusLoading: string;
    statusAnalyzing: string;
    statusParsed: string;
    statusError: string;
    copyOutput: string;
    noItems: string;
    askAi: {
      label: string;
      hint: string;
      copyPrompt: string;
      copiedPrompt: string;
      geminiNotice: string;
      trimmedNotice: string;
    };
    detailsHeadings: {
      platforms: string;
      options: string;
      environment: string;
      installs: string;
      privileges: string;
      downloads: string;
      integrity: string;
      sideEffects: string;
      notes: string;
    };
  };
  install: {
    heading: string;
    lead: string;
    download: {
      label: string;
      cta: string;
      href: string;
      note: string;
    };
    methods: Array<{
      label: string;
      command: string;
      note?: string;
      inspectLink?: {
        before: string;
        linkLabel: string;
        after: string;
      };
    }>;
    sourceNote: {
      prefix: string;
      linkLabel: string;
      href: string;
      suffix: string;
    };
    terminalTitle: string;
    flagsHeading: string;
    flagsLead: string;
    tableHead: { flag: string; effect: string };
    flags: Array<{ flag: string; effect: string }>;
    exitCodesNote: string;
    scopeHeading: string;
    scopeItems: Array<{ term: string; detail: string }>;
    relatedHeading: string;
    relatedIntro: string;
    relatedTools: Array<{ name: string; url: string; note: string }>;
    ackText: string;
  };
  footer: {
    statement: string;
    links: Array<{ label: string; href: string; external?: boolean }>;
    licenseNote: string;
  };
}

export const COPY: Record<Locale, PortalCopy> = {
  en: {
    meta: {
      title: "shxray, inspect shell installers before running",
      description:
        "See what a curl | bash installer script does without running it. Local static analysis in CLI or browser Wasm.",
    },
    nav: {
      skip: "Skip to content",
      workbench: "Try it",
      install: "Install",
      reference: "Options",
      switchAltLabel: "日本語",
      switchAltHref: "/ja/",
      langSuggestLabel: "Language suggestion",
      langSuggestDismiss: "Dismiss language suggestion",
    },
    hero: {
      title: "Inspect shell installers before running.",
      lead: "See what a curl | bash script does without running it.",
      primaryCta: "Inspect a script",
      secondaryCta: "Install CLI",
      copy: "Copy",
      copied: "Copied",
      statusStatic: "Never executes",
      reportHeading: "Report v1",
      linesUnit: "lines",
    },
    platforms: {
      heading: "Built for local inspection.",
      lead: "Reads from stdin or a file, parses the shell grammar, and lists what the script would do.",
      rows: [
        {
          label: "Detected targets",
          value: "Normalizes amd64 and arm64 from uname, case, and $OSTYPE branches.",
          code: "linux, darwin, freebsd / x86_64, aarch64",
        },
        {
          label: "Syntax-aware parser",
          value: "Parses real Bash and POSIX sh grammar with sh-syntax 0.8.7 (mvdan/sh), never regex scraping.",
          code: "Bash (default), POSIX sh (--posix)",
        },
        {
          label: "Runtime permissions",
          value: "Never runs the script and never requests network access.",
          code: "deno run --allow-read --allow-env",
        },
        {
          label: "Shared schema",
          value: "Terminal view and browser playground read the same AnalysisReport object.",
          code: "AnalysisReport (version: 1)",
        },
        {
          label: "Output language",
          value: "English and Japanese summaries, selected by flag or system locale.",
          code: "--lang en | --lang ja",
        },
      ],
    },
    mapping: {
      heading: "From raw shell to structured facts.",
      lead: "Every extracted claim keeps its source line so you can verify what triggered it.",
      leftTitle: "installer.sh",
      tabDefault: "shxray",
      tabJson: "shxray --json",
    },
    workbench: {
      heading: "Try any script in your browser.",
      lead: "Runs locally inside a Web Worker with Wasm. Nothing leaves this tab.",
      loadFile: "Open local .sh",
      dropHint: "Paste a script or drop a local .sh file here.",
      noAutoFetchNote: {
        before:
          "Automatic fetching from a URL is not supported. A remote server could serve different content to a browser than to curl (cloaking), or abuse the visitor's network and IP. Save the script locally first with ",
        command: "curl -fsSL https://example.com/install.sh -o install.sh",
        after: ", then drop the file above or paste its contents.",
      },
      shellLabel: "Grammar",
      langLabel: "Report language",
      sourceLabel: "Shell script input",
      tabs: {
        summary: "Summary and flow",
        details: "Details",
        json: "JSON",
        terminal: "Terminal",
      },
      statusReady: "Prerendered",
      statusLoading: "Loading parser…",
      statusAnalyzing: "Inspecting…",
      statusParsed: "Parsed locally",
      statusError: "Parse error",
      copyOutput: "Copy output",
      noItems: "None detected.",
      askAi: {
        label: "Ask AI",
        hint: "Passes the static report summary only.",
        copyPrompt: "Copy prompt",
        copiedPrompt: "Prompt copied",
        geminiNotice: "Prompt copied. Paste it into the Gemini tab.",
        trimmedNotice: "Shortened for URL length; full prompt copied to clipboard.",
      },
      detailsHeadings: {
        platforms: "Platforms",
        options: "CLI flags",
        environment: "Environment variables",
        installs: "Install paths",
        privileges: "Privileges",
        downloads: "Downloads",
        integrity: "Integrity checks",
        sideEffects: "Side effects",
        notes: "Analysis notes",
      },
    },
    install: {
      heading: "Run shxray in your terminal.",
      lead: "Download a prebuilt single binary from GitHub Releases, no runtime required.",
      download: {
        label: "Direct binary download",
        cta: "Download from GitHub Releases",
        href: "https://github.com/Tiryoh/shxray/releases/latest",
        note: "Standalone binary for Linux and macOS.",
      },
      methods: [
        {
          label: "Or with curl | sh (yes, really)",
          command: "curl -sSfL https://raw.githubusercontent.com/Tiryoh/shxray/main/install.sh | sh",
          inspectLink: {
            before: "Of course you can install it with curl too. Feel free to ",
            linkLabel: "inspect install.sh in the workbench above",
            after: " before running it.",
          },
        },
      ],
      sourceNote: {
        prefix: "Prefer building from source with Deno 2.9+? See the ",
        linkLabel: "GitHub README",
        href: "https://github.com/Tiryoh/shxray#install",
        suffix: ".",
      },
      terminalTitle: "shxray tests/fixtures/installer.sh",
      flagsHeading: "CLI options and exit codes.",
      flagsLead: "Reads stdin when no file path is given; prints help if stdin is a terminal.",
      tableHead: { flag: "Flag", effect: "Behavior" },
      flags: [
        { flag: "--json", effect: "Print the versioned AnalysisReport (version 1) as JSON." },
        { flag: "--verbose", effect: "Append the detailed branch tree and per-category facts." },
        {
          flag: "--web",
          effect:
            "Compress the script into a #s= URL fragment and open it in this workbench (macOS/Linux; never sent to a server).",
        },
        {
          flag: "--no-browser",
          effect:
            "With --web, print the URL instead of launching a browser (OSC 8 link on TTY; raw URL on pipes or --plain).",
        },
        {
          flag: "--copy",
          effect: "With --web, copy the URL to the clipboard via OSC 52 on an interactive TTY.",
        },
        { flag: "--lang <en|ja>", effect: "Choose English or Japanese prose output." },
        { flag: "--posix", effect: "Parse input as POSIX sh instead of Bash." },
        {
          flag: "--plain, --no-color",
          effect:
            "Disable ANSI color and terminal escape sequences (also automatic when piped or NO_COLOR is set).",
        },
      ],
      exitCodesNote:
        "Exit codes: 0 analysis finished, 1 usage or I/O error, 2 syntax error (prints report with parse.ok false).",
      scopeHeading: "Scope and limits",
      scopeItems: [
        {
          term: "Static pass only",
          detail: "Nothing runs, including command substitutions and heredoc payloads.",
        },
        {
          term: "Every branch shown",
          detail: "Lists both sides of if and case without guessing which path runs.",
        },
        {
          term: "Unresolved variables",
          detail: "Runtime values stay written as $URL unless assigned a single literal.",
        },
        {
          term: "No remote fetch",
          detail: "Neither the CLI nor this site downloads URLs found inside a script.",
        },
      ],
      relatedHeading: "Related tools",
      relatedIntro:
        "Different tools solve adjacent parts of shell safety. shxray focuses on local static inspection in place of bash.",
      relatedTools: [
        { name: "ShellCheck", url: "https://github.com/koalaman/shellcheck", note: "Static linter for shell bugs and pitfalls." },
        { name: "vet", url: "https://github.com/vet-run/vet", note: "Diffs remote scripts and prompts before running." },
        { name: "shellsentry", url: "https://github.com/3leaps/shellsentry", note: "Risk scanner with JSON and SARIF output." },
        { name: "explainshell", url: "https://www.explainshell.com/", note: "Maps command flags to man page text." },
      ],
      ackText: "Concept inspired by curl-bash-explain.",
    },
    footer: {
      statement: "Read the script before you pipe it.",
      links: [
        { label: "GitHub", href: "https://github.com/Tiryoh/shxray", external: true },
        { label: "MIT License", href: "https://github.com/Tiryoh/shxray/blob/main/LICENSE", external: true },
        {
          label: "Third-party licenses",
          href: "https://github.com/Tiryoh/shxray/blob/main/THIRD_PARTY_LICENSES.md",
          external: true,
        },
      ],
      licenseNote: "shxray.tiryoh.com, open source under the MIT License.",
    },
  },

  ja: {
    meta: {
      title: "shxray｜curl | bash の中身を実行前に確認",
      description:
        "インストールスクリプトを実行せずに解析。どこに何を入れ、sudo やダウンロードを行うかをローカルだけで一覧にします。",
    },
    nav: {
      skip: "本文へスキップ",
      workbench: "試してみる",
      install: "CLI",
      reference: "オプション",
      switchAltLabel: "English",
      switchAltHref: "/",
      langSuggestLabel: "言語の提案",
      langSuggestDismiss: "言語の提案を閉じる",
    },
    hero: {
      title: "curl | bash の中身、実行前にまるごと確認",
      lead: "スクリプトは実行せず、どこに何を入れて sudo を使うのかを一覧にします。",
      primaryCta: "ブラウザで試す",
      secondaryCta: "CLI を使う",
      copy: "コピー",
      copied: "コピー済",
      statusStatic: "実行せずに解析",
      reportHeading: "解析結果",
      linesUnit: "行",
    },
    platforms: {
      heading: "実行しない。外にも送らない",
      lead: "手元の端末やブラウザの中だけで中身を読み取り、起きることを整理します。",
      rows: [
        {
          label: "対応する OS と CPU",
          value: "uname や case の分岐から、対応する OS とアーキテクチャを抜き出します。",
          code: "linux, darwin, freebsd / x86_64, aarch64",
        },
        {
          label: "シェルの文法どおりに読む",
          value: "文字列のざっくり検索ではなく、Bash や POSIX sh の構文に沿って読み取ります（sh-syntax 0.8.7）。",
          code: "Bash (既定), POSIX sh (--posix)",
        },
        {
          label: "最小限の権限だけ",
          value: "スクリプトを実行せず、ネットワーク接続も一切行いません。",
          code: "deno run --allow-read --allow-env",
        },
        {
          label: "CLI もブラウザも同じ結果",
          value: "ターミナル表示もこのページの試用結果も、同じ JSON（AnalysisReport v1）から作っています。",
          code: "AnalysisReport (version: 1)",
        },
        {
          label: "日本語と英語に対応",
          value: "要約も処理の流れも、フラグや環境変数に合わせて切り替えられます。",
          code: "--lang en | --lang ja",
        },
      ],
    },
    mapping: {
      heading: "どの行が何をするのか、そのまま追える",
      lead: "抜き出した項目にはすべて行番号が付くので、元の記述をすぐ確認できます。",
      leftTitle: "installer.sh",
      tabDefault: "shxray（通常表示）",
      tabJson: "shxray --json",
    },
    workbench: {
      heading: "ブラウザでそのまま試せます",
      lead: "このタブの中（Web Worker）だけで解析します。貼り付けたスクリプトはどこにも送信されません。",
      loadFile: "ローカルの .sh を開く",
      dropHint: "貼り付けるか、.sh ファイルをここにドロップ",
      noAutoFetchNote: {
        before:
          "URL からの自動取得には対応していません。サーバー側で curl とブラウザに別の中身を出し分ける偽装や、閲覧者のネットワーク・IP を踏み台にされるリスクを避けるためです。まず手元の端末で ",
        command: "curl -fsSL https://example.com/install.sh -o install.sh",
        after: " のように保存してから、その .sh ファイルを上にドロップ（または中身を貼り付け）してください。",
      },
      shellLabel: "シェル",
      langLabel: "出力言語",
      sourceLabel: "シェルスクリプト入力",
      tabs: {
        summary: "要約と流れ",
        details: "詳しく見る",
        json: "JSON",
        terminal: "CLI 出力",
      },
      statusReady: "読み込み済み",
      statusLoading: "解析エンジンを準備中…",
      statusAnalyzing: "解析中…",
      statusParsed: "ローカルで解析しました",
      statusError: "構文エラー",
      copyOutput: "結果をコピー",
      noItems: "見つかりませんでした。",
      askAi: {
        label: "AI に聞く",
        hint: "解析結果の要約だけを渡します",
        copyPrompt: "プロンプトをコピー",
        copiedPrompt: "コピーしました",
        geminiNotice: "プロンプトをコピーしました。開いた Gemini に貼り付けてください。",
        trimmedNotice: "URL 長に合わせて要約を渡しました（全文もコピー済み）。",
      },
      detailsHeadings: {
        platforms: "対応 OS / CPU",
        options: "CLI オプション",
        environment: "環境変数",
        installs: "インストール先",
        privileges: "sudo・権限チェック",
        downloads: "ダウンロード",
        integrity: "チェックサム・署名検証",
        sideEffects: "気をつけたい処理",
        notes: "解析メモ",
      },
    },
    install: {
      heading: "いつものターミナルから使う",
      lead: "GitHub Releases から単一バイナリをそのままダウンロードできます。ランタイムは不要です。",
      download: {
        label: "バイナリを直接ダウンロード",
        cta: "GitHub Releases からダウンロード",
        href: "https://github.com/Tiryoh/shxray/releases/latest",
        note: "Linux・macOS 向けの単一バイナリです。",
      },
      methods: [
        {
          label: "もちろん curl でも入れられます",
          command: "curl -sSfL https://raw.githubusercontent.com/Tiryoh/shxray/main/install.sh | sh",
          inspectLink: {
            before: "気になる方は、ぜひ上のブラウザ版で ",
            linkLabel: "install.sh の中身を先にチェック",
            after: " してからどうぞ。",
          },
        },
      ],
      sourceNote: {
        prefix: "Deno 2.9 以降でソースからビルドしたい場合は ",
        linkLabel: "GitHub の README",
        href: "https://github.com/Tiryoh/shxray#install",
        suffix: " を参照してください。",
      },
      terminalTitle: "shxray --lang ja tests/fixtures/installer.sh",
      flagsHeading: "よく使うオプションと終了コード",
      flagsLead: "ファイルを指定しないときは標準入力を読みます。引数なしで実行するとヘルプが出ます。",
      tableHead: { flag: "オプション", effect: "できること" },
      flags: [
        { flag: "--json", effect: "解析結果（AnalysisReport v1）を JSON で出力します。" },
        { flag: "--verbose", effect: "詳細な分岐ツリーと項目ごとの一覧をあわせて表示します。" },
        {
          flag: "--web",
          effect:
            "スクリプトを #s= URL フラグメントに圧縮してこのブラウザ版で開きます（macOS / Linux、サーバーへは送信しません）。",
        },
        {
          flag: "--no-browser",
          effect:
            "--web と併用し、ブラウザを起動せず URL を出力します（TTY では OSC 8 リンク、パイプや --plain では生 URL）。",
        },
        {
          flag: "--copy",
          effect: "--web と併用し、対話端末から OSC 52 で URL をクリップボードへコピーします。",
        },
        { flag: "--lang <en|ja>", effect: "出力の言語を日本語か英語に切り替えます。" },
        { flag: "--posix", effect: "Bash の代わりに POSIX sh として読み取ります。" },
        {
          flag: "--plain, --no-color",
          effect:
            "色付けや端末エスケープをオフにします（パイプ接続時や NO_COLOR 設定時は自動オフ）。",
        },
      ],
      exitCodesNote:
        "終了コード: 0 解析完了、1 使い方・読み込みエラー、2 構文エラー（parse.ok: false で結果を出力）。",
      scopeHeading: "できることと限界",
      scopeItems: [
        {
          term: "実行はしません",
          detail: "コマンド置換やヒアドキュメントを含め、入力スクリプトは一切動かしません。",
        },
        {
          term: "分岐はすべて見せます",
          detail: "if や case のどちらが通るかは決めつけず、候補をそのまま並べます。",
        },
        {
          term: "実行時に決まる変数はそのまま",
          detail: "値が確定しない変数は $URL のように元の表記で残します。",
        },
        {
          term: "外部へ取りに行きません",
          detail: "CLI もこのサイトも、スクリプト内に書かれた URL にはアクセスしません。",
        },
      ],
      relatedHeading: "あわせて知っておきたいツール",
      relatedIntro:
        "目的の異なる便利な関連ツールもあります。shxray は bash の代わりに手元で中身を調べる用途に特化しています。",
      relatedTools: [
        { name: "ShellCheck", url: "https://github.com/koalaman/shellcheck", note: "シェルスクリプトの構文ミスや落とし穴を見つける静的リンタ。" },
        { name: "vet", url: "https://github.com/vet-run/vet", note: "リモートスクリプトの差分を確認してから承認・実行できるツール。" },
        { name: "shellsentry", url: "https://github.com/3leaps/shellsentry", note: "危険なパターンを検出して JSON や SARIF で出力。" },
        { name: "explainshell", url: "https://www.explainshell.com/", note: "コマンドのオプションを man ページの解説と並べて確認。" },
      ],
      ackText: "発想のきっかけは curl-bash-explain です。",
    },
    footer: {
      statement: "bash に渡す前に、shxray で確認しよう",
      links: [
        { label: "GitHub", href: "https://github.com/Tiryoh/shxray", external: true },
        { label: "MIT License", href: "https://github.com/Tiryoh/shxray/blob/main/LICENSE", external: true },
        {
          label: "サードパーティライセンス",
          href: "https://github.com/Tiryoh/shxray/blob/main/THIRD_PARTY_LICENSES.md",
          external: true,
        },
      ],
      licenseNote: "shxray.tiryoh.com（MIT License）",
    },
  },
};
