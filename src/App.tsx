import { ArrowLeft, Check, CheckCircle2, ChevronDown, ChevronRight, Clipboard, Download, ExternalLink, ImageOff, Lightbulb, Loader2, RefreshCw, Send, Share2, Smartphone, Sparkles, Wand2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getSourceLabel } from "./activityConfig";
import { AdminDashboard } from "./AdminDashboard";
import { getMerchantFromUrl, trackProductEntry, trackShareClick } from "./analytics";
import { loadSavedShareState, saveShareState } from "./localState";
import { defaultMerchantProfile, fetchMerchantProfile } from "./merchantProfile";
import { getMerchantAssets, selectAsset } from "./mockAssets";
import { CopyPublisher, DeeplinkPublisher, NativeSharePublisher, getFullShareText, openReviewAppFirst, prepareShareFiles } from "./publishers";
import { generateShareDraft } from "./qwen";
import { invokeXhsShare, prepareXhsShare, type XhsPreparation } from "./xhsShare";
import { createXhsMiniappHandoff, openXhsMiniapp, type XhsMiniappHandoff } from "./xhsMiniapp";
import type { AppStep, KeywordSelection, MockAsset, PublishResult, ShareDraft, SharePlatform } from "./types";

const platforms: Array<{ id: SharePlatform; label: string; hint: string; tagline: string; logo: string }> = [
  { id: "redbook", label: "小红书", hint: "图文种草", tagline: "种草传播 · 内容分享", logo: "小" },
  { id: "meituan", label: "美团", hint: "门店评价", tagline: "提升评分 · 增加曝光", logo: "美" },
  { id: "dianping", label: "大众点评", hint: "探店评价", tagline: "探店推荐 · 口碑传播", logo: "评" },
];
const progressSteps = ["读取商家信息", "生成分享文案", "准备分享图片"];
const platformName = (platform: SharePlatform) => platforms.find(item => item.id === platform)!.label;
type PublishMode = "recommended" | "official" | "native" | "manual";
type XhsFlowState = "ready" | "connecting" | "prepared" | "opened" | "fallback" | "returned";

export default function App() {
  const context = useMemo(() => {
    const search = new URLSearchParams(window.location.search);
    const source = search.get("source") || search.get("entry") || "nfc";
    return {
      ...getMerchantFromUrl(),
      source,
      campaign: search.get("campaign") || "huizhi-share",
      isAdmin: search.get("admin") === "1" || window.location.pathname.replace(/\/$/, "").endsWith("/admin"),
      keywordEntry: !["off", "none", "quick"].includes((search.get("keyword") || search.get("mode") || "").toLowerCase()),
    };
  }, []);
  const scope = `${context.merchantId}:${context.campaign}`;
  const isAndroidDevice = /Android/i.test(navigator.userAgent);
  const [step, setStep] = useState<AppStep>("intro");
  const [profile, setProfile] = useState(defaultMerchantProfile);
  const [profileState, setProfileState] = useState<"loading" | "ready" | "error">("loading");
  const [profileError, setProfileError] = useState("");
  const [profileRetry, setProfileRetry] = useState(0);
  const [draft, setDraft] = useState<ShareDraft | null>(null);
  const [asset, setAsset] = useState<MockAsset>(getMerchantAssets(defaultMerchantProfile)[0]);
  const [assetCursor, setAssetCursor] = useState(0);
  const [platform, setPlatform] = useState<SharePlatform>("redbook");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [loadingIndex, setLoadingIndex] = useState(0);
  const [keywordOpen, setKeywordOpen] = useState(false);
  const [preferences, setPreferences] = useState<KeywordSelection>({ services: [], features: [], length: "简短自然" });
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [mediaState, setMediaState] = useState<"loading" | "ready" | "error">("loading");
  const [mediaError, setMediaError] = useState("");
  const [mediaRetry, setMediaRetry] = useState(0);
  const [xhs, setXhs] = useState<XhsPreparation | null>(null);
  const [xhsHandoff, setXhsHandoff] = useState<XhsMiniappHandoff | null>(null);
  const [handoffRetry, setHandoffRetry] = useState(0);
  const [xhsError, setXhsError] = useState("");
  const [xhsRetry, setXhsRetry] = useState(0);
  const [publishBusy, setPublishBusy] = useState(false);
  const [platformAdapting, setPlatformAdapting] = useState(false);
  const [publishMode, setPublishMode] = useState<PublishMode | null>(null);
  const [xhsFlowState, setXhsFlowState] = useState<XhsFlowState>("ready");
  const [downloadBusy, setDownloadBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const generationTimer = useRef<number>();
  const generationController = useRef<AbortController>();
  const platformController = useRef<AbortController>();
  const platformOperation = useRef(0);
  const platformDrafts = useRef<Partial<Record<SharePlatform, ShareDraft>>>({});
  const generating = useRef(false);
  const publishLock = useRef(false);
  const downloadLock = useRef(false);
  const copyLock = useRef(false);
  const draftRevision = useRef(0);
  const operation = useRef(0);
  const publishTimer = useRef<number>();
  const publishController = useRef<AbortController>();
  const lastPublishMode = useRef<PublishMode | null>(null);
  const awaitingReturn = useRef(false);
  const mounted = useRef(true);
  const restored = useRef(false);
  const autoGenerationStarted = useRef(false);
  const payload = draft ? { ...draft, assets: [asset.url] } : null;
  const assets = useMemo(() => getMerchantAssets(profile), [profile]);

  useEffect(() => {
    mounted.current = true;
    let leftPage = false;
    const onVisibility = () => {
      if (document.hidden) {
        leftPage = true;
        if (publishLock.current) awaitingReturn.current = true;
        return;
      }
      if (!leftPage) return;
      leftPage = false;
      if (!awaitingReturn.current) return;
      awaitingReturn.current = false;
      operation.current += 1;
      publishController.current?.abort();
      publishController.current = undefined;
      publishLock.current = false;
      setPublishBusy(false);
      setPublishMode(null);
      window.clearTimeout(publishTimer.current);
      const returnedMode = lastPublishMode.current;
      lastPublishMode.current = null;
      if (returnedMode === "recommended") setXhsFlowState("returned");
      setMessage(returnedMode === "recommended"
        ? "已返回滔田 AI，草稿仍保留。是否发布成功请在小红书内确认。"
        : "已返回，草稿已保留。发布结果请在目标平台确认。");
    };
    const onPageHide = () => {
      leftPage = true;
      if (publishLock.current) awaitingReturn.current = true;
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onVisibility);
    return () => {
      mounted.current = false;
      generation.current += 1;
      window.clearInterval(generationTimer.current);
      generationController.current?.abort();
      platformController.current?.abort();
      operation.current += 1;
      publishController.current?.abort();
      window.clearTimeout(publishTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (context.isAdmin) return;
    const controller = new AbortController();
    setProfileState("loading");
    setProfileError("");
    fetchMerchantProfile({ merchantId: context.merchantId, signal: controller.signal })
      .then(next => {
        if (controller.signal.aborted) return;
        setProfile(next);
        setProfileState("ready");
        setPreferences({ services: [], features: [], length: next.lengthOptions[0] || "简短自然" });
        const saved = loadSavedShareState(scope);
        const currentAssets = getMerchantAssets(next);
        const savedAsset = currentAssets.find(item => item.url === saved.asset?.url);
        if (!restored.current && saved.draft && savedAsset && saved.platform) {
          draftRevision.current += 1;
          setDraft(saved.draft);
          setAsset(savedAsset);
          setPlatform(saved.platform);
          platformDrafts.current = { [saved.platform]: saved.draft };
          setStep("result");
          setMessage("已恢复上次草稿");
        } else if (!restored.current) {
          setAsset(currentAssets[0]);
        }
        restored.current = true;
        trackProductEntry(next.id, next.name);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setProfileState("error");
        setProfileError(err instanceof Error ? err.message : "商家资料加载失败");
      });
    return () => controller.abort();
  }, [context, profileRetry, scope]);

  useEffect(() => {
    if (context.isAdmin || profileState !== "ready" || step !== "intro" || draft || !restored.current || autoGenerationStarted.current) return;
    autoGenerationStarted.current = true;
    void handleGenerate();
  }, [context.isAdmin, draft, profileState, step]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (keywordOpen && !dialog.open) dialog.showModal();
    if (!keywordOpen && dialog.open) dialog.close();
  }, [keywordOpen]);

  useEffect(() => {
    if (!draft) return;
    const controller = new AbortController();
    let objectUrl = "";
    setFiles([]);
    setPreviewUrl("");
    setMediaState("loading");
    setMediaError("");
    prepareShareFiles([asset.url], controller.signal).then(next => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(next[0]);
      setPreviewUrl(objectUrl);
      setFiles(next);
      setMediaState("ready");
    }).catch(err => {
      if (controller.signal.aborted) return;
      setMediaState("error");
      setMediaError(err instanceof Error ? err.message : "图片读取失败");
    });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [draft, asset.url, mediaRetry]);

  useEffect(() => {
    if (!draft || platform !== "redbook" || profileState !== "ready") return;
    const controller = new AbortController();
    setXhs(null);
    setXhsError("");
    const timeout = window.setTimeout(() => controller.abort("timeout"), 15000);
    prepareXhsShare(profile.id, controller.signal).then(next => {
      if (!controller.signal.aborted) setXhs(next);
    }).catch(err => {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setXhsError(err instanceof Error && err.name !== "AbortError" ? err.message : "小红书通道准备超时，可重试");
      }
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [draft, platform, profile.id, profileState, xhsRetry]);

  useEffect(() => {
    if (context.isAdmin || profileState !== "ready" || step !== "result" || !draft || platform !== "redbook") return;
    const controller = new AbortController();
    setXhsHandoff(null);
    setXhsFlowState("connecting");
    void createXhsMiniappHandoff({
      merchantId: profile.id,
      source: context.source,
      payload: { ...draft, assets: [asset.url] },
      signal: controller.signal,
    }).then(handoff => {
      if (controller.signal.aborted) return;
      setXhsHandoff(handoff);
      setXhsFlowState("prepared");
    }).catch(err => {
      if (controller.signal.aborted) return;
      setXhsHandoff(null);
      setXhsFlowState("fallback");
      setMessage(err instanceof Error ? err.message : "小红书跳转准备失败，请重试");
    });
    return () => controller.abort();
  }, [asset.url, context.isAdmin, context.source, draft, handoffRetry, platform, profile.id, profileState, step]);

  function persist(nextDraft: ShareDraft, nextAsset: MockAsset, nextPlatform = platform) {
    const saved = saveShareState({ draft: nextDraft, asset: nextAsset, platform: nextPlatform }, scope);
    setStorageNotice(saved ? "" : "浏览器未能保存草稿，请在离开前复制文案。");
  }

  async function handleGenerate(selection = preferences) {
    if (generating.current || profileState !== "ready") return;
    generating.current = true;
    draftRevision.current += 1;
    const id = ++generation.current;
    const controller = new AbortController();
    generationController.current = controller;
    platformController.current?.abort();
    platformOperation.current += 1;
    setPlatformAdapting(false);
    platformDrafts.current = {};
    setKeywordOpen(false);
    setStep("generating");
    setError("");
    setCopied(false);
    setMessage("");
    setXhsHandoff(null);
    setXhsFlowState("ready");
    setLoadingIndex(0);
    const timer = window.setInterval(() => {
      if (mounted.current && generation.current === id) setLoadingIndex(index => Math.min(index + 1, progressSteps.length - 1));
    }, 800);
    generationTimer.current = timer;
    try {
      const generated = await generateShareDraft({ ...context, platform, profile, preferences: selection, signal: controller.signal });
      if (!mounted.current || generation.current !== id) return;
      const cursor = draft ? assetCursor + 1 : 0;
      const nextAsset = selectAsset(generated, cursor, profile);
      setDraft(generated);
      platformDrafts.current = { [platform]: generated };
      setAsset(nextAsset);
      setAssetCursor(cursor);
      persist(generated, nextAsset);
      setStep("result");
    } catch (err) {
      if (mounted.current && generation.current === id) setError(err instanceof Error ? err.message : "生成失败，请重试");
    } finally {
      window.clearInterval(timer);
      if (generation.current === id) generating.current = false;
    }
  }

  function cancelGeneration() {
    generation.current += 1;
    generationController.current?.abort();
    window.clearInterval(generationTimer.current);
    generating.current = false;
    setStep(draft ? "result" : "intro");
    setError("");
  }

  function toggleKeyword(group: "services" | "features", value: string) {
    setPreferences(current => {
      const exists = current[group].includes(value);
      if (!exists && current.services.length + current.features.length >= 4) return current;
      return { ...current, [group]: exists ? current[group].filter(item => item !== value) : [...current[group], value] };
    });
  }

  async function copyDraft(silent = false) {
    if (!payload || copyLock.current) return;
    copyLock.current = true;
    const revision = draftRevision.current;
    try {
      const result = await new CopyPublisher().publish(payload);
      if (!mounted.current || draftRevision.current !== revision) return;
      setCopied(result.success);
      if (!silent || !result.success) setMessage(result.message || "");
    } finally {
      copyLock.current = false;
    }
  }

  async function downloadAsset() {
    if (downloadLock.current || mediaState !== "ready" || !files[0]) return;
    downloadLock.current = true;
    setDownloadBusy(true);
    const url = URL.createObjectURL(files[0]);
    const link = document.createElement("a");
    try {
      link.href = url;
      link.download = files[0].name;
      document.body.appendChild(link);
      link.click();
      setMessage("已发起图片下载，请检查手机保存结果。");
    } catch {
      setMessage("图片下载未完成，可长按图片保存。");
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      downloadLock.current = false;
      setDownloadBusy(false);
    }
  }

  function switchAsset() {
    if (!draft || publishLock.current) return;
    const cursor = assetCursor + 1;
    const next = selectAsset(draft, cursor, profile);
    setAssetCursor(cursor);
    setAsset(next);
    setXhsHandoff(null);
    setXhsFlowState("ready");
    setMessage("");
    persist(draft, next);
  }

  async function selectPublishPlatform(nextPlatform: SharePlatform) {
    if (publishLock.current || platformAdapting || nextPlatform === platform) return;
    const previousPlatform = platform;
    const previousDraft = draft;
    setPlatform(nextPlatform);
    setXhsHandoff(null);
    setXhsFlowState("ready");
    setMessage("");
    if (!draft) return;

    const cached = platformDrafts.current[nextPlatform];
    if (cached) {
      draftRevision.current += 1;
      setDraft(cached);
      setCopied(false);
      persist(cached, asset, nextPlatform);
      return;
    }

    platformController.current?.abort();
    const controller = new AbortController();
    platformController.current = controller;
    const id = ++platformOperation.current;
    setPlatformAdapting(true);
    try {
      const adapted = await generateShareDraft({ ...context, platform: nextPlatform, profile, preferences, signal: controller.signal });
      if (!mounted.current || controller.signal.aborted || platformOperation.current !== id) return;
      platformDrafts.current[nextPlatform] = adapted;
      draftRevision.current += 1;
      setDraft(adapted);
      setCopied(false);
      setMessage(`已按${platformName(nextPlatform)}调整文案。`);
      persist(adapted, asset, nextPlatform);
    } catch (err) {
      if (controller.signal.aborted || platformOperation.current !== id) return;
      setPlatform(previousPlatform);
      if (previousDraft) setDraft(previousDraft);
      setMessage(err instanceof Error ? `${platformName(nextPlatform)}文案适配失败：${err.message}` : "平台文案适配失败，请重试");
    } finally {
      if (platformOperation.current === id) {
        setPlatformAdapting(false);
        platformController.current = undefined;
      }
    }
  }

  function openPreparedXhsMiniapp(handoff: XhsMiniappHandoff) {
    if (publishLock.current) return;
    const expiresAt = Date.parse(handoff.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      setXhsHandoff(null);
      setXhsFlowState("connecting");
      setMessage("跳转链接已过期，正在更新，请稍候再点一次。");
      setHandoffRetry(value => value + 1);
      return;
    }

    publishLock.current = true;
    awaitingReturn.current = false;
    window.clearTimeout(publishTimer.current);
    setPublishBusy(true);
    setPublishMode("recommended");
    lastPublishMode.current = "recommended";
    const id = ++operation.current;
    setXhsFlowState("opened");
    setMessage("已请求打开小红书小程序；如果没有跳转，请确认使用手机访问后重试。");
    try {
      openXhsMiniapp(handoff.launchUrl);
      trackShareClick(profile.id, profile.name, platform);
    } catch (err) {
      publishLock.current = false;
      lastPublishMode.current = null;
      setPublishBusy(false);
      setPublishMode(null);
      setXhsFlowState("fallback");
      setMessage(err instanceof Error ? err.message : "小程序没有打开，请使用下方备用方式");
      return;
    }
    publishTimer.current = window.setTimeout(() => {
      if (!mounted.current || operation.current !== id) return;
      if (document.hidden) return;
      publishLock.current = false;
      setPublishBusy(false);
      setPublishMode(null);
      setXhsFlowState("fallback");
      setMessage("小程序可能没有打开。文案已保留，请选择下方备用方式继续发布。");
    }, 2500);
  }

  async function publish(mode: PublishMode = "recommended") {
    if (!payload || publishLock.current) return;
    publishLock.current = true;
    setPublishBusy(true);
    setPublishMode(mode);
    lastPublishMode.current = mode;
    if (platform === "redbook" && mode === "recommended") setXhsFlowState("connecting");
    const id = ++operation.current;
    const current = () => mounted.current && operation.current === id;
    const controller = new AbortController();
    publishController.current?.abort();
    publishController.current = controller;
    setMessage("");
    publishTimer.current = window.setTimeout(() => {
      if (!current()) return;
      controller.abort("timeout");
      operation.current += 1;
      publishController.current = undefined;
      publishLock.current = false;
      setPublishBusy(false);
      setPublishMode(null);
      if (mode === "recommended") setXhsFlowState("ready");
      setMessage(mode === "recommended"
        ? "连接小红书超时，草稿已保留。请检查网络后重试。"
        : "尚未收到分享结果，草稿已保留。关闭分享窗口后可重试。");
    }, 30000);
    let awaitingOfficial = false;
    try {
      let result: PublishResult;
      if (platform !== "redbook") {
        await openReviewAppFirst(platform, platform === "meituan" ? profile.meituanUrl : profile.dianpingUrl);
        result = { success: true, mode: "deeplink", outcome: "requested", message: `已请求打开${platformName(platform)}门店链接，尚未确认发布` };
      } else if (mode === "manual") {
        result = await new DeeplinkPublisher("home").publish(payload);
      } else if (mode === "recommended") {
        throw new Error("小红书跳转尚未准备好，请稍候后重试");
      } else if (mode === "official" && xhs?.enabled) {
        if (!copied) throw new Error("文案尚未复制");
        if (Date.now() >= (xhs.validUntil || 0)) {
          setXhsRetry(value => value + 1);
          throw new Error("正在更新官方通道，请准备完成后再次点击分享");
        }
        let failedSynchronously = false;
        invokeXhsShare(payload, xhs, () => {
          failedSynchronously = true;
          if (current()) {
            setMessage("小红书官方分享未完成，可重试或主动选择备用方式。");
            publishLock.current = false;
            setPublishBusy(false);
            setPublishMode(null);
            window.clearTimeout(publishTimer.current);
          }
        });
        if (failedSynchronously) return;
        awaitingOfficial = true;
        result = { success: true, mode: "api", outcome: "requested", message: "已请求小红书官方分享，正文请粘贴已复制的文案；最终发布仍需你确认。" };
      } else {
        result = await new NativeSharePublisher(files).publish(payload);
      }
      if (!current()) return;
      setMessage(result.message || "");
      if (result.success && !(platform === "redbook" && mode === "recommended")) trackShareClick(profile.id, profile.name, platform);
    } catch (err) {
      if (current() && !(err instanceof DOMException && err.name === "AbortError")) {
        if (mode === "recommended") setXhsFlowState("ready");
        setMessage(err instanceof Error ? err.message : "分享未完成，请重试");
      }
    } finally {
      if (current() && !awaitingOfficial) {
        window.clearTimeout(publishTimer.current);
        publishTimer.current = window.setTimeout(() => {
          if (!current()) return;
          publishController.current = undefined;
          publishLock.current = false;
          setPublishBusy(false);
          setPublishMode(null);
        }, 1000);
      }
    }
  }

  async function copyAndOpenSelectedPlatform() {
    if (!payload || publishLock.current || platformAdapting) return;
    if (platform === "redbook") {
      if (!xhsHandoff) {
        setMessage(xhsFlowState === "fallback" ? "小红书连接暂时不可用，请使用下方重试或备用方式。" : "正在准备小红书跳转，请稍候。");
        return;
      }
      void copyDraft(true);
      openPreparedXhsMiniapp(xhsHandoff);
      return;
    }
    await copyDraft();
    await publish();
  }

  if (context.isAdmin) return <AdminDashboard />;
  const mediaPreview = (
    <div className="preview-card">
      {mediaState === "error" ? (
        <div className="asset-error"><ImageOff size={32} /><span>{mediaError}</span>
          <button onClick={() => setMediaRetry(value => value + 1)}><RefreshCw size={16} />重试图片</button>
        </div>
      ) : mediaState === "loading" || !previewUrl ? <div className="asset-error"><Loader2 className="spin" size={28} /><span>正在准备图片</span></div>
        : <img key={previewUrl} src={previewUrl} alt={asset.title}
        onError={() => { setMediaState("error"); setMediaError("图片显示失败，请重试或更换素材"); }} />}
      <div className="asset-caption"><span>{asset.title}</span><div className="asset-actions">
        <button title="保存图片" onClick={() => void downloadAsset()} disabled={mediaState !== "ready" || downloadBusy}><Download size={17} />保存</button>
        <button title="更换图片" onClick={switchAsset} disabled={assets.length < 2 || publishBusy}><RefreshCw size={17} />换图</button>
      </div></div>
    </div>
  );

  return (
    <main className="app-shell">
      <div className="phone-frame">
        <header className="topbar"><div><strong>AI 分享打卡工具</strong></div>
          <span className="source-pill">{getSourceLabel(context.source)}</span></header>
        {profileState !== "ready" ? (
          <section className="screen profile-status" role="status">
            {profileState === "loading" ? <><Loader2 className="spin" size={28} /><h2>正在加载活动信息</h2></> : <>
              <h2>商家资料暂不可用</h2><p>{profileError}</p>
              <button className="secondary-button" onClick={() => setProfileRetry(value => value + 1)}><RefreshCw size={18} />重新加载</button>
            </>}
          </section>
        ) : <>
          {(step === "intro" || step === "generating") && <section className="screen generating-screen">
            <Loader2 className="spin" size={36} /><h2>正在生成分享内容</h2>
            <p>{profile.name}</p><div className="progress-card">{progressSteps.map((item, index) =>
              <div className={`progress-row ${index <= loadingIndex ? "active" : ""}`} key={item}><span>{index < loadingIndex ? <Check size={15} /> : index + 1}</span>{item}</div>
            )}</div>
            {error && <div className="error-box" role="alert"><strong>生成未完成</strong><span>{error}</span>
              <button onClick={() => void handleGenerate()}><RefreshCw size={16} />重试</button></div>}
            {draft && <button className="page-back-button" onClick={cancelGeneration}><ArrowLeft size={18} />返回草稿</button>}
          </section>}
          {step === "result" && draft && <section className="screen result-screen">
            {isAndroidDevice && <div className="browser-tip result-browser-tip">
              <span className="browser-tip-icon"><Lightbulb size={24} /></span>
              <span><strong>建议使用手机浏览器</strong><small>如果当前在微信里，请点右上角 ...，选择“在浏览器打开”，保存图片和跳转会更稳定。</small></span>
              <ExternalLink size={28} aria-hidden="true" />
            </div>}
            {mediaPreview}
            <article className="draft-card"><span className="eyebrow">{draft.generationSource === "template" ? "参考草稿 · 发布前按实际情况改一改" : "AI 起草 · 发布前核对信息"}</span>
              <h2>{draft.title}</h2><p>{draft.body}</p><div className="tag-list">{draft.tags.map(tag => <span key={tag}>#{tag}</span>)}</div>
              <div className="draft-meta"><span>{profile.name}</span><span>{platformName(platform)}</span></div>
            </article>
            <div className="platform-panel result-platform-panel">
              <h2 className="section-heading"><Sparkles size={16} />选择要发布的平台<Sparkles size={16} /></h2>
              <div className="platform-toggle" role="group" aria-label="发布平台">{platforms.map(item =>
                <button key={item.id} aria-pressed={platform === item.id} className={platform === item.id ? "active" : ""} disabled={publishBusy || platformAdapting} onClick={() => void selectPublishPlatform(item.id)}>
                  <span className={`platform-logo ${item.id}`}>{item.logo}</span><strong>{item.label}</strong><span>{item.hint}</span>
                  {platform === item.id && <span className="selected-badge"><Check size={13} /></span>}
                </button>)}</div>
              <p className={`platform-selection-hint${platformAdapting ? " adapting" : ""}`}>
                {platformAdapting ? <><Loader2 className="spin" size={14} />正在为{platformName(platform)}优化文案...</> : <>已选择{platformName(platform)}。点击下方按钮，复制文案并打开{platformName(platform)}。</>}
              </p>
            </div>
            <div className="action-row">
              <button className="secondary-button" onClick={() => void copyDraft()}><Clipboard size={20} /><span>{copied ? "已复制文案" : "复制文案"}</span></button>
              <button className="secondary-button" onClick={() => void handleGenerate()}><Wand2 size={20} /><span>换一版文案</span></button>
            </div>
            <div className="publish-controls">
              {platform === "redbook" && xhsFlowState !== "ready" && <section className="xhs-channel" aria-label="小红书发布状态">
                <div className="xhs-channel-heading">
                  <span className="xhs-channel-mark" aria-hidden="true">小</span>
                  <span><strong>小红书小程序</strong><small>传送文案和图片</small></span>
                  <span className="xhs-channel-badge">推荐方式</span>
                </div>
                <div className="xhs-flow" role="status">
                  <span className="complete"><CheckCircle2 size={18} /><span><strong>分享内容</strong><small>已准备好</small></span></span>
                  <span className={["connecting", "prepared"].includes(xhsFlowState) ? "active" : ["opened", "returned"].includes(xhsFlowState) ? "complete" : ""}>
                    <Smartphone size={18} /><span><strong>打开小程序</strong><small>{xhsFlowState === "connecting" ? "正在准备" : xhsFlowState === "prepared" ? "草稿已准备，待点击" : ["opened", "returned"].includes(xhsFlowState) ? "已请求打开" : "等待打开"}</small></span>
                  </span>
                  <span className={["opened", "fallback", "returned"].includes(xhsFlowState) ? "active" : ""}><Check size={18} /><span><strong>发布确认</strong><small>{xhsFlowState === "returned" ? "请核对结果" : xhsFlowState === "fallback" ? "请选择备用方式" : xhsFlowState === "opened" ? "等待你确认" : "在小红书内完成"}</small></span></span>
                </div>
                <p>{xhsFlowState === "connecting"
                  ? "正在准备安全跳转链接，准备好后点一次下方按钮即可打开小红书。"
                  : xhsFlowState === "prepared"
                    ? "内容已准备好。点一次下方按钮即可打开小红书。"
                  : xhsFlowState === "fallback"
                    ? "没有成功进入小程序也没关系，文案和图片仍保留在本页。"
                  : "系统会把文案和图片传到小程序，发布前请你再次确认。"}</p>
                {xhsFlowState === "fallback" && !xhsHandoff && <button className="secondary-button" onClick={() => setHandoffRetry(value => value + 1)}><RefreshCw size={16} />重新准备跳转</button>}
              </section>}
              {platform === "redbook" && <details className={`fallback-panel${xhsFlowState === "fallback" ? " urgent" : ""}`} open={xhsFlowState === "fallback"}>
                <summary><span>{xhsFlowState === "fallback" ? "小程序没打开？请选择备用方式" : "更多打开方式"}</span><ChevronDown size={16} aria-hidden="true" /></summary>
                {xhsFlowState === "fallback" && <p className="fallback-help">建议先点“打开小红书 App”。文案已复制，可直接粘贴；如需图片，请使用上方“保存”按钮单独保存。</p>}
                <div className="fallback-actions">
                  <button className="fallback-primary" disabled={publishBusy} onClick={() => void publish("manual")}><ExternalLink size={17} /><span>打开小红书 App</span></button>
                  <button disabled={publishBusy} onClick={() => void copyDraft()}><Clipboard size={17} /><span>{copied ? "再次复制文案" : "复制备用文案"}</span></button>
                  {typeof navigator.share === "function" && <button disabled={publishBusy || mediaState !== "ready"} onClick={() => void publish("native")}><Share2 size={17} /><span>打开系统分享</span></button>}
                  {xhs?.enabled && <button disabled={publishBusy || mediaState !== "ready" || !copied} onClick={() => void publish("official")}><Share2 size={17} /><span>网页官方分享</span></button>}
                </div>
                {xhsError && <div className="xhs-channel-error">
                  <span>{xhsError}</span>
                  <button aria-label="重试网页官方分享" title="重试网页官方分享" onClick={() => setXhsRetry(value => value + 1)}><RefreshCw size={16} /></button>
                </div>}
              </details>}
            </div>
          </section>}
          {(message || storageNotice) && <div className="status-area" role="status" aria-live="polite">
            {message && <p className="publish-message">{message}</p>}{storageNotice && <p className="storage-notice">{storageNotice}</p>}
          </div>}
          {step === "result" && <footer className="bottom-cta">
            <button className="primary-button" disabled={platformAdapting || publishBusy || (platform === "redbook" && (mediaState !== "ready" || !xhsHandoff))} onClick={() => void copyAndOpenSelectedPlatform()}>
              {publishBusy ? <Loader2 className="spin" size={20} /> : <Send size={20} />}
              {platformAdapting ? `正在优化${platformName(platform)}文案`
                : platform !== "redbook" ? `复制文案并打开${platformName(platform)}`
                : publishBusy ? "正在打开小红书"
                  : xhsFlowState === "connecting" ? "正在准备小红书跳转"
                    : xhsFlowState === "prepared" ? "复制文案并打开小红书"
                  : ["opened", "returned"].includes(xhsFlowState) ? "复制文案并重新打开小红书" : "复制文案并打开小红书"}
              <ChevronRight size={18} />
            </button>
          </footer>}
        </>}
      </div>
      {draft && <aside className="desktop-note"><strong>{platformName(platform)}草稿</strong>
        <textarea aria-label="完整分享文案" readOnly value={getFullShareText({ ...draft, assets: [asset.url] })} />
      </aside>}
      <dialog className="keyword-modal-card" ref={dialogRef} onCancel={() => setKeywordOpen(false)} onClose={() => setKeywordOpen(false)} aria-labelledby="keyword-title">
        <button className="keyword-close" aria-label="关闭关键词选择" onClick={() => setKeywordOpen(false)}><X size={20} /></button>
        <h2 id="keyword-title">分享重点</h2>
        <div className="keyword-modal-scroll">
          {(["services", "features"] as const).map(group => <fieldset className="keyword-group" key={group}>
            <legend>{group === "services" ? "产品与服务" : "体验与特色"}</legend>
            <div className="keyword-chip-list">{(group === "services" ? profile.serviceKeywords : profile.featureKeywords).map(item =>
              <label key={item}><input type="checkbox" checked={preferences[group].includes(item)} onChange={() => toggleKeyword(group, item)}
                disabled={!preferences[group].includes(item) && preferences.services.length + preferences.features.length >= 4} /><span>{item}</span></label>
            )}</div>
          </fieldset>)}
          <fieldset className="keyword-group"><legend>文案长度</legend><div className="keyword-chip-list">{profile.lengthOptions.map(item =>
            <label key={item}><input type="radio" name="draft-length" checked={preferences.length === item} onChange={() => setPreferences(current => ({ ...current, length: item }))} /><span>{item}</span></label>
          )}</div></fieldset>
        </div>
        <div className="keyword-confirm-note">{preferences.services.length + preferences.features.length} / 4 个重点</div>
        <button className="primary-button keyword-confirm" onClick={() => void handleGenerate()}><Wand2 size={18} />生成分享草稿</button>
      </dialog>
    </main>
  );
}
