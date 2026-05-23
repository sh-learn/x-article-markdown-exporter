(function () {
  const params = new URLSearchParams(location.search);
  const username = normalizeUsername(params.get("username"));
  const limit = clampNumber(Number(params.get("limit")), 1, 500);

  const usernameText = document.getElementById("usernameText");
  const limitText = document.getElementById("limitText");
  const startButton = document.getElementById("startButton");
  const cancelButton = document.getElementById("cancelButton");
  const statusText = document.getElementById("statusText");
  const countText = document.getElementById("countText");
  const progressBar = document.getElementById("progressBar");
  const logList = document.getElementById("logList");

  const X_BEARER_TOKEN = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";
  const USER_BY_SCREEN_NAME = {
    queryId: "IGgvgiOx4QZndDHuD3x9TQ",
    operationName: "UserByScreenName",
    features: {
      hidden_profile_subscriptions_enabled: true,
      profile_label_improvements_pcf_label_in_post_enabled: true,
      responsive_web_profile_redirect_enabled: true,
      rweb_tipjar_consumption_enabled: true,
      verified_phone_label_enabled: true,
      subscriptions_verification_info_is_identity_verified_enabled: true,
      subscriptions_verification_info_verified_since_enabled: true,
      highlights_tweets_tab_ui_enabled: true,
      responsive_web_twitter_article_notes_tab_enabled: true,
      subscriptions_feature_can_gift_premium: true,
      creator_subscriptions_tweet_preview_api_enabled: true,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: true,
      responsive_web_graphql_timeline_navigation_enabled: true
    },
    fieldToggles: {
      withPayments: true,
      withAuxiliaryUserLabels: true
    }
  };
  const USER_ARTICLES_TWEETS = {
    queryId: "Je4iEZEskCc-65kXexYyWQ",
    operationName: "UserArticlesTweets",
    features: {
      rweb_video_screen_enabled: true,
      rweb_cashtags_enabled: true,
      profile_label_improvements_pcf_label_in_post_enabled: true,
      responsive_web_profile_redirect_enabled: true,
      rweb_tipjar_consumption_enabled: true,
      verified_phone_label_enabled: true,
      creator_subscriptions_tweet_preview_api_enabled: true,
      responsive_web_graphql_timeline_navigation_enabled: true,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: true,
      premium_content_api_read_enabled: true,
      communities_web_enable_tweet_community_results_fetch: true,
      c9s_tweet_anatomy_moderator_badge_enabled: true,
      responsive_web_grok_analyze_button_fetch_trends_enabled: true,
      responsive_web_grok_analyze_post_followups_enabled: true,
      rweb_cashtags_composer_attachment_enabled: true,
      responsive_web_jetfuel_frame: true,
      responsive_web_grok_share_attachment_enabled: true,
      responsive_web_grok_annotations_enabled: true,
      articles_preview_enabled: true,
      responsive_web_edit_tweet_api_enabled: true,
      rweb_conversational_replies_downvote_enabled: true,
      graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
      view_counts_everywhere_api_enabled: true,
      longform_notetweets_consumption_enabled: true,
      responsive_web_twitter_article_tweet_consumption_enabled: true,
      content_disclosure_indicator_enabled: true,
      content_disclosure_ai_generated_indicator_enabled: true,
      responsive_web_grok_show_grok_translated_post: true,
      responsive_web_grok_analysis_button_from_backend: true,
      post_ctas_fetch_enabled: true,
      freedom_of_speech_not_reach_fetch_enabled: true,
      standardized_nudges_misinfo: true,
      tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
      longform_notetweets_rich_text_read_enabled: true,
      longform_notetweets_inline_media_enabled: true,
      responsive_web_grok_image_annotation_enabled: true,
      responsive_web_grok_imagine_annotation_enabled: true,
      responsive_web_grok_community_note_auto_translation_is_enabled: true,
      responsive_web_enhance_cards_enabled: true
    },
    fieldToggles: {
      withPayments: true,
      withAuxiliaryUserLabels: true,
      withArticleRichContentState: true,
      withArticlePlainText: true,
      withArticleSummaryText: true,
      withArticleVoiceOver: true,
      withGrokAnalyze: true,
      withDisallowedReplyControls: true
    }
  };

  let activeRunId = null;
  let cancelled = false;
  let outputDirHandle = null;
  let articlesDirHandle = null;
  let meta = null;
  const collectedArticles = [];

  init();

  function init() {
    usernameText.textContent = username || "-";
    limitText.textContent = String(limit);
    startButton.addEventListener("click", startCollection);
    cancelButton.addEventListener("click", () => {
      cancelled = true;
      addLog("已请求停止，当前文章保存后会收尾。");
      setProgress(collectedArticles.length, limit, "正在停止...");
    });

    if (!username) {
      setError("缺少用户名，请从插件弹窗重新打开。");
      startButton.disabled = true;
    }
  }

  async function startCollection() {
    if (!username) return;

    cancelled = false;
    activeRunId = String(Date.now());
    startButton.disabled = true;
    cancelButton.disabled = false;
    setProgress(0, limit, "请选择保存文件夹...");

    try {
      await prepareOutputDirectory();
      await writeTextFile(outputDirHandle, "RUNNING.txt", `X Article export started at ${new Date().toISOString()}\nUser: @${username}\nTarget: ${limit}\n`);

      setProgress(0, limit, "正在通过 X Web API 读取文章...");
      const response = await collectArticlesByApi(username, limit);

      if (!response.articles || !response.articles.length) {
        throw new Error("未读取到该用户的文章。请确认该用户有公开文章，且当前账号可见。");
      }

      meta = response.meta;
      addLog(`找到 ${response.articles.length} 篇文章，开始逐篇保存。`);
      await writeSummaryFiles();

      for (let index = 0; index < response.articles.length; index += 1) {
        if (cancelled) break;
        await collectAndSaveArticle(response.articles[index], index, response.articles.length);
      }

      await writeSummaryFiles();
      await writeZipFile();
      await writeTextFile(outputDirHandle, "DONE.txt", `Finished at ${new Date().toISOString()}\nCollected: ${collectedArticles.length}\n`);
      await removeFileIfExists(outputDirHandle, "RUNNING.txt");

      setProgress(collectedArticles.length, response.articles.length, cancelled ? "已停止，已保存当前进度。" : "采集完成。");
      addLog(cancelled ? "已停止。已保存当前进度和 ZIP。" : "完成。已保存 Markdown、汇总文件和 ZIP。");
    } catch (error) {
      setError(error.message || String(error));
      addLog(`错误：${error.message || String(error)}`);
    } finally {
      cancelButton.disabled = true;
      startButton.disabled = false;
    }
  }

  async function prepareOutputDirectory() {
    if (typeof window.showDirectoryPicker !== "function") {
      throw new Error("当前 Chrome 不支持文件夹写入。请升级 Chrome，或允许扩展页面使用 File System Access API。");
    }

    const rootHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    const exportDirName = `x-articles-${username}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    outputDirHandle = await rootHandle.getDirectoryHandle(exportDirName, { create: true });
    articlesDirHandle = await outputDirHandle.getDirectoryHandle("articles", { create: true });
    addLog(`保存目录：${exportDirName}`);
  }

  async function collectArticlesByApi(usernameValue, targetCount) {
    const user = await fetchUserByScreenName(usernameValue);
    const userId = user && user.rest_id;
    if (!userId) {
      throw new Error(`未能通过 X API 找到用户 @${usernameValue}。请确认已登录 X，且用户名正确。`);
    }

    const articles = [];
    const seen = new Set();
    let cursor = "";
    let requests = 0;
    const maxRequests = Math.max(2, Math.ceil(targetCount / 20) + 3);

    addLog(`已解析用户 ID：${userId}`);

    while (!cancelled && articles.length < targetCount && requests < maxRequests) {
      const count = Math.min(40, Math.max(20, targetCount - articles.length + 5));
      const json = await fetchUserArticles(userId, count, cursor);
      requests += 1;

      const batch = extractArticlesFromApiResponse(json, usernameValue, requests);
      batch.forEach((article) => {
        if (articles.length >= targetCount) return;
        if (!article.id || seen.has(article.id)) return;
        seen.add(article.id);
        articles.push(article);
      });
      markDuplicateBodies(articles);

      setProgress(articles.length, targetCount, `API 已读取 ${articles.length}/${targetCount}`);
      cursor = findBottomCursor(json);
      if (!cursor || !batch.length) break;
      await delay(500);
    }

    return {
      articles: articles.slice(0, targetCount),
      meta: {
        username: usernameValue,
        limit: targetCount,
        sourceUrl: `https://x.com/${usernameValue}/articles`,
        exportedAt: new Date().toISOString(),
        source: "x-web-graphql",
        requests
      }
    };
  }

  function markDuplicateBodies(articles) {
    const groups = new Map();
    articles.forEach((article) => {
      const key = bodyFingerprint(article.text || "");
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(article);
    });

    groups.forEach((items) => {
      if (items.length < 2) return;
      items.forEach((article) => {
        article.detailError = article.detailError || "检测到多篇文章正文重复，API 解析结果不可信。";
        article.extractionWarnings = Array.isArray(article.extractionWarnings) ? article.extractionWarnings : [];
        if (!article.extractionWarnings.includes("duplicate body fingerprint")) {
          article.extractionWarnings.push("duplicate body fingerprint");
        }
      });
    });
  }

  function bodyFingerprint(text) {
    return normalizeText(text).replace(/\s+/g, "").slice(0, 240);
  }

  async function fetchUserByScreenName(usernameValue) {
    const json = await graphQlGet(USER_BY_SCREEN_NAME, {
      screen_name: usernameValue,
      withSafetyModeUserFields: true
    });
    const result = json && json.data && json.data.user && json.data.user.result;
    if (result && result.__typename === "User") return result;
    return findFirstObject(json, (value) => value && value.__typename === "User" && value.rest_id);
  }

  async function fetchUserArticles(userId, count, cursor) {
    const variables = {
      userId: String(userId),
      count,
      includePromotedContent: true,
      withQuickPromoteEligibilityTweetFields: true,
      withVoice: true
    };
    if (cursor) variables.cursor = cursor;
    return graphQlGet(USER_ARTICLES_TWEETS, variables);
  }

  async function graphQlGet(operation, variables) {
    const csrf = await getXCookie("ct0");
    const params = new URLSearchParams({
      variables: JSON.stringify(variables || {}),
      features: JSON.stringify(operation.features || {}),
      fieldToggles: JSON.stringify(operation.fieldToggles || {})
    });
    const url = `https://x.com/i/api/graphql/${operation.queryId}/${operation.operationName}?${params.toString()}`;
    const headers = {
      authorization: `Bearer ${decodeURIComponent(X_BEARER_TOKEN)}`,
      "content-type": "application/json",
      "x-twitter-active-user": "yes",
      "x-twitter-client-language": "zh-cn"
    };
    if (csrf) headers["x-csrf-token"] = csrf;

    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      headers
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`X API 请求失败：${operation.operationName} HTTP ${response.status} ${text.slice(0, 240)}`);
    }
    try {
      return JSON.parse(text);
    } catch (_) {
      throw new Error(`X API 返回不是 JSON：${text.slice(0, 240)}`);
    }
  }

  function getXCookie(name) {
    return new Promise((resolve) => {
      if (!chrome.cookies || !chrome.cookies.get) {
        resolve("");
        return;
      }
      chrome.cookies.get({ url: "https://x.com/", name }, (cookie) => {
        resolve(cookie && cookie.value ? cookie.value : "");
      });
    });
  }

  function extractArticlesFromApiResponse(json, usernameValue, apiResponseCount) {
    const tweets = extractTimelineTweets(json);
    const seen = new Set();
    return tweets.map((tweet) => {
      const id = String(tweet.rest_id || (tweet.legacy && tweet.legacy.id_str) || "");
      if (!id || seen.has(id)) return null;
      seen.add(id);

      const bundle = extractArticleTextBundle(tweet, id);
      const fallbackText = normalizeText(
        (tweet.note_tweet && tweet.note_tweet.note_tweet_results && tweet.note_tweet.note_tweet_results.result && tweet.note_tweet.note_tweet_results.result.text) ||
        (tweet.legacy && tweet.legacy.full_text) ||
        ""
      );
      const text = bundle.text || fallbackText;
      const title = bundle.title || firstLine(text) || id;
      const createdAt = normalizeApiDate(tweet.legacy && tweet.legacy.created_at);
      const isTruncated = isProbablyTruncated(text);

      return {
        id,
        author: usernameValue,
        url: `https://x.com/${usernameValue}/article/${id}`,
        articleUrl: `https://x.com/${usernameValue}/article/${id}`,
        title,
        text,
        createdAt,
        capturedAt: new Date().toISOString(),
        source: "api-direct",
        apiResponseCount,
        extractionPath: bundle.path || "UserArticlesTweets",
        extractionWarnings: bundle.warnings,
        isTruncated,
        detailError: !text || isTruncated ? "X API 返回正文为空或疑似截断。" : ""
      };
    }).filter((article) => article && (article.text || article.title));
  }

  function extractTimelineTweets(json) {
    const ordered = [];
    const fallback = [];
    const seen = new Set();

    walkJson(json, (value) => {
      if (!value || typeof value !== "object") return;
      const timelineTweet = value.content && value.content.itemContent && value.content.itemContent.tweet_results && value.content.itemContent.tweet_results.result;
      if (timelineTweet) pushTweet(ordered, seen, unwrapTweet(timelineTweet));

      if (Array.isArray(value.items)) {
        value.items.forEach((item) => {
          const result = item && item.item && item.item.itemContent && item.item.itemContent.tweet_results && item.item.itemContent.tweet_results.result;
          if (result) pushTweet(ordered, seen, unwrapTweet(result));
        });
      }
    });

    walkJson(json, (value) => {
      if (!value || typeof value !== "object") return;
      if (value.__typename === "Tweet" && value.rest_id) {
        pushTweet(fallback, seen, value);
      }
      if (value.__typename === "TweetWithVisibilityResults" && value.tweet) {
        pushTweet(fallback, seen, value.tweet);
      }
    });

    return ordered.concat(fallback);
  }

  function unwrapTweet(value) {
    if (!value || typeof value !== "object") return null;
    if (value.__typename === "Tweet") return value;
    if (value.__typename === "TweetWithVisibilityResults") return value.tweet || null;
    return null;
  }

  function pushTweet(list, seen, tweet) {
    if (!tweet || !tweet.rest_id || seen.has(tweet.rest_id)) return;
    seen.add(tweet.rest_id);
    list.push(tweet);
  }

  function findBottomCursor(json) {
    let cursor = "";
    walkJson(json, (value) => {
      if (cursor || !value || typeof value !== "object") return;
      const content = value.content || value;
      if (content.cursorType === "Bottom" && content.value) {
        cursor = content.value;
      }
    });
    return cursor;
  }

  function extractArticleTextBundle(root, articleId) {
    const titleCandidates = [];
    const bodyCandidates = [];
    let order = 0;

    walkJson(root, (value, key, path) => {
      if (typeof value !== "string") return;
      const text = normalizeText(value);
      if (!isUsefulArticleString(text, articleId)) return;

      const keyText = String(key || "").toLowerCase();
      const pathText = path.join(".").toLowerCase();
      if (/title|headline/.test(keyText) && text.length <= 180) {
        titleCandidates.push(text);
        return;
      }

      if (shouldUseAsArticleBodyText(keyText, pathText)) {
        bodyCandidates.push({
          text,
          priority: textPriority(keyText, pathText),
          order,
          path: path.join(".")
        });
      }
      order += 1;
    });

    const positiveCandidates = bodyCandidates.filter((item) => item.priority > 0);
    const strongestPriority = positiveCandidates.reduce((max, item) => Math.max(max, item.priority), 0);
    const orderedBodyCandidates = positiveCandidates
      .filter((item) => item.priority >= Math.max(1, strongestPriority - 25))
      .sort((a, b) => a.order - b.order);

    const title = chooseTitle(titleCandidates);
    const body = dedupeBlocks(orderedBodyCandidates.map((item) => item.text)).join("\n\n");
    const text = stripLeadingTitle(body, title);
    const warnings = [];
    if (bodyCandidates.length !== orderedBodyCandidates.length) {
      warnings.push(`filtered ${bodyCandidates.length - orderedBodyCandidates.length} non-body strings`);
    }

    return {
      title,
      text: [title, text].filter(Boolean).join("\n\n"),
      path: orderedBodyCandidates[0] ? orderedBodyCandidates[0].path : "",
      warnings
    };
  }

  function walkJson(value, visitor, key, path, seen) {
    const currentPath = path || [];
    const currentSeen = seen || new WeakSet();
    visitor(value, key, currentPath);
    if (!value || typeof value !== "object" || currentSeen.has(value)) return;
    currentSeen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item, index) => walkJson(item, visitor, String(index), currentPath.concat(String(index)), currentSeen));
      return;
    }
    Object.keys(value).forEach((childKey) => {
      walkJson(value[childKey], visitor, childKey, currentPath.concat(childKey), currentSeen);
    });
  }

  function findFirstObject(value, predicate) {
    let found = null;
    walkJson(value, (item) => {
      if (!found && predicate(item)) found = item;
    });
    return found;
  }

  function shouldUseAsArticleBodyText(keyText, pathText) {
    if (/(summary|preview|description|voiceover|voice_over|accessibility|alttext|alt_text)/.test(keyText)) return false;
    if (/(summary|preview|voiceover|voice_over|accessibility|alttext|alt_text)/.test(pathText)) return false;
    if (/(user_results|userresult|profile|author|avatar|screen_name|username|bio|professional)/.test(pathText)) return false;
    if (/(media_entities|extended_entities|binding_values|card|cover|thumbnail|image|photo|video|urls|hashtags|symbols|user_mentions)/.test(pathText)) return false;
    if (/(plain.?text|body|markdown|rich.?text|text|content|paragraph|block)/.test(keyText)) return true;
    return /(article|publishedarticles|articleentities|richcontent|paragraph|block)/.test(pathText);
  }

  function isUsefulArticleString(text, articleId) {
    if (!text || text.length < 2) return false;
    if (text === articleId) return false;
    if (/^https?:\/\//.test(text)) return false;
    if (isOpaqueApiId(text)) return false;
    if (/^[A-Za-z0-9_./:-]{1,80}$/.test(text)) return false;
    if (/^(Tweet|User|Article|Timeline|Query|Mutation|Api|GraphQL)$/i.test(text)) return false;
    return /[\u4e00-\u9fffA-Za-z]/.test(text);
  }

  function isOpaqueApiId(text) {
    const value = String(text || "").trim();
    if (/^QXBp[A-Za-z0-9+/=_-]{16,}$/.test(value)) return true;
    return /^[A-Za-z0-9+/=_-]{32,}$/.test(value) && !/\s/.test(value) && !/[\u4e00-\u9fff]/.test(value);
  }

  function textPriority(keyText, pathText) {
    let score = 0;
    if (/plain.?text|body|markdown/.test(keyText)) score += 50;
    if (/content|rich.?text|text/.test(keyText)) score += 25;
    if (/article|publishedarticles|articleentities/.test(pathText)) score += 30;
    if (/paragraph|block|richcontent/.test(pathText)) score += 15;
    if (/summary|preview|description|voiceover|voice_over/.test(keyText) || /summary|preview|voiceover|voice_over/.test(pathText)) score -= 100;
    if (/user|profile|bio|author|media_entities|extended_entities|binding_values|card|cover|thumbnail|image|photo|video|urls|hashtags|symbols|user_mentions/.test(pathText)) score -= 100;
    return score;
  }

  function chooseTitle(values) {
    return dedupeBlocks(values)
      .filter((value) => value.length <= 180 && !isProbablyTruncated(value))
      .sort((a, b) => a.length - b.length)[0] || "";
  }

  function dedupeBlocks(values) {
    const blocks = [];
    values.forEach((value) => {
      const text = normalizeText(value);
      if (!text) return;
      if (blocks.some((existing) => existing === text || existing.includes(text))) return;
      for (let index = blocks.length - 1; index >= 0; index -= 1) {
        if (text.includes(blocks[index])) blocks.splice(index, 1);
      }
      blocks.push(text);
    });
    return blocks;
  }

  function isProbablyTruncated(text) {
    const value = String(text || "").trim();
    if (!value) return false;
    if (/(\.\.\.|…)$/.test(value)) return true;
    return /(^|\n).{8,}(\.\.\.|…)(\n|$)/.test(value);
  }

  function normalizeApiDate(value) {
    const date = new Date(value || "");
    return Number.isNaN(date.getTime()) ? String(value || "") : date.toISOString();
  }

  async function collectAndSaveArticle(summary, index, total) {
    setProgress(index, total, `正在保存文章 ${index + 1}/${total}...`);
    addLog(`读取：${summary.title || summary.url}`);

    const article = summary;
    if (article.isTruncated || article.detailError) {
      addLog(`正文未确认完整：${article.detailError || "API 返回疑似截断正文。"}`);
    }

    collectedArticles.push(article);
    const fileName = `${String(collectedArticles.length).padStart(3, "0")}-${slugify(article.id || article.title || "article")}.md`;
    await writeTextFile(articlesDirHandle, fileName, articleToMarkdown(article, username));
    await writeSummaryFiles();
    setProgress(collectedArticles.length, total, `已保存 ${collectedArticles.length}/${total}`);
  }

  async function writeSummaryFiles() {
    const currentMeta = meta || {
      username,
      limit,
      sourceUrl: `https://x.com/${username}/articles`,
      exportedAt: new Date().toISOString()
    };
    const files = makeArticleMarkdownFiles(collectedArticles, currentMeta);
    const readme = files.find((file) => file.path === "README.md");
    const combined = files.find((file) => file.path === "articles.md");
    if (readme) await writeTextFile(outputDirHandle, "README.md", readme.text);
    if (combined) await writeTextFile(outputDirHandle, "articles.md", combined.text);
  }

  async function writeZipFile() {
    const currentMeta = meta || {
      username,
      limit,
      sourceUrl: `https://x.com/${username}/articles`,
      exportedAt: new Date().toISOString()
    };
    const zipBlob = createZip(makeArticleMarkdownFiles(collectedArticles, currentMeta));
    const zipName = `x-articles-${username}-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
    await writeBlobFile(outputDirHandle, zipName, zipBlob);
  }

  function makeArticleMarkdownFiles(articles, currentMeta) {
    const files = [];
    const indexLines = [
      `# X articles by @${currentMeta.username}`,
      "",
      `- Exported at: ${currentMeta.exportedAt}`,
      `- Requested count: ${currentMeta.limit}`,
      `- Collected count: ${articles.length}`,
      `- Source: ${currentMeta.sourceUrl}`,
      "",
      "## Articles",
      ""
    ];

    articles.forEach((article, index) => {
      const title = article.title || firstLine(article.text) || article.id || "article";
      const fileName = `articles/${String(index + 1).padStart(3, "0")}-${slugify(article.id || title)}.md`;
      indexLines.push(`${index + 1}. [${title}](${fileName}) - ${article.url}`);
      files.push({
        path: fileName,
        text: articleToMarkdown(article, currentMeta.username)
      });
    });

    files.unshift({ path: "README.md", text: `${indexLines.join("\n")}\n` });
    files.push({
      path: "articles.md",
      text: articles.map((article) => articleToMarkdown(article, currentMeta.username)).join("\n\n---\n\n")
    });
    return files;
  }

  function articleToMarkdown(article, author) {
    const title = article.title || firstLine(article.text) || article.id || "Untitled article";
    const body = stripLeadingTitle(article.text || "", title);
    const lines = [
      "---",
      `id: "${escapeYaml(article.id)}"`,
      `author: "${escapeYaml(author)}"`,
      `url: "${escapeYaml(article.url)}"`,
      `created_at: "${escapeYaml(article.createdAt)}"`,
      `source: "${escapeYaml(article.source || "list-preview")}"`,
      `complete: ${article.detailError || article.isTruncated ? "false" : "true"}`,
      "---",
      "",
      `# ${title}`,
      "",
      body || "_No article content captured from the current X page._",
      "",
      "## Metadata",
      "",
      `- URL: ${article.url}`,
      `- Captured at: ${article.capturedAt || ""}`
    ];

    if (article.detailError) {
      lines.push(`- Detail read warning: ${article.detailError}`);
    }
    if (article.source) {
      lines.push(`- Source: ${article.source}`);
    }
    if (article.apiResponseCount != null) {
      lines.push(`- Captured API responses: ${article.apiResponseCount}`);
    }
    if (article.extractionPath) {
      lines.push(`- Extraction path: ${article.extractionPath}`);
    }
    if (article.extractionWarnings && article.extractionWarnings.length) {
      lines.push(`- Extraction warnings: ${article.extractionWarnings.join("; ")}`);
    }

    return `${lines.join("\n")}\n`;
  }

  async function writeTextFile(directoryHandle, name, text) {
    const fileHandle = await directoryHandle.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  async function writeBlobFile(directoryHandle, name, blob) {
    const fileHandle = await directoryHandle.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  async function removeFileIfExists(directoryHandle, name) {
    try {
      await directoryHandle.removeEntry(name);
    } catch (_) {
      // Missing marker is fine.
    }
  }

  function setProgress(collected, total, status) {
    const safeTotal = Math.max(total || 1, 1);
    const percent = Math.min(100, Math.round((collected / safeTotal) * 100));
    statusText.textContent = status || "处理中...";
    countText.textContent = `${collected}/${safeTotal}`;
    progressBar.style.width = `${percent}%`;
  }

  function setError(message) {
    document.body.classList.add("is-error");
    statusText.textContent = message;
  }

  function addLog(message) {
    const item = document.createElement("li");
    item.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    logList.appendChild(item);
    logList.scrollTop = logList.scrollHeight;
  }

  function createZip(files) {
    const encoder = new TextEncoder();
    const records = [];
    const central = [];
    let offset = 0;

    files.forEach((file) => {
      const nameBytes = encoder.encode(file.path);
      const data = encoder.encode(file.text);
      const crc = crc32(data);
      const zipDate = getZipDateParts(file.lastModified || new Date());
      const local = concatBytes([
        u32(0x04034b50),
        u16(20),
        u16(0x0800),
        u16(0),
        u16(zipDate.time),
        u16(zipDate.date),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(nameBytes.length),
        u16(0),
        nameBytes,
        data
      ]);

      const centralRecord = concatBytes([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(0),
        u16(zipDate.time),
        u16(zipDate.date),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(nameBytes.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes
      ]);

      records.push(local);
      central.push(centralRecord);
      offset += local.length;
    });

    const centralBlob = concatBytes(central);
    const end = concatBytes([
      u32(0x06054b50),
      u16(0),
      u16(0),
      u16(files.length),
      u16(files.length),
      u32(centralBlob.length),
      u32(offset),
      u16(0)
    ]);

    return new Blob([...records, centralBlob, end], { type: "application/zip" });
  }

  function u16(value) {
    const bytes = new Uint8Array(2);
    new DataView(bytes.buffer).setUint16(0, value, true);
    return bytes;
  }

  function u32(value) {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
    return bytes;
  }

  function getZipDateParts(value) {
    const date = value instanceof Date ? value : new Date(value);
    const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const year = Math.max(1980, safeDate.getFullYear());
    return {
      date: ((year - 1980) << 9) | ((safeDate.getMonth() + 1) << 5) | safeDate.getDate(),
      time: (safeDate.getHours() << 11) | (safeDate.getMinutes() << 5) | Math.floor(safeDate.getSeconds() / 2)
    };
  }

  function concatBytes(parts) {
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    const resultBytes = new Uint8Array(length);
    let offset = 0;
    parts.forEach((part) => {
      resultBytes.set(part, offset);
      offset += part.length;
    });
    return resultBytes;
  }

  function crc32(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  const crcTable = Array.from({ length: 256 }, (_, index) => {
    let c = index;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return c >>> 0;
  });

  function normalizeUsername(value) {
    return String(value || "").trim().replace(/^@/, "").replace(/[^A-Za-z0-9_]/g, "");
  }

  function normalizeText(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").trim();
  }

  function slugify(value) {
    return String(value || "article").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "article";
  }

  function firstLine(value) {
    return String(value || "").split(/\n+/).map((line) => line.trim()).find(Boolean) || "";
  }

  function stripLeadingTitle(text, title) {
    const normalizedText = String(text || "").trim();
    const normalizedTitle = String(title || "").trim();
    if (!normalizedText || !normalizedTitle) return normalizedText;
    if (normalizedText === normalizedTitle) return "";
    if (normalizedText.startsWith(`${normalizedTitle}\n`)) {
      return normalizedText.slice(normalizedTitle.length).replace(/^\n+/, "");
    }
    return normalizedText;
  }

  function escapeYaml(value) {
    return String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  function clampNumber(value, min, max) {
    if (!Number.isFinite(value)) return min;
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
})();
