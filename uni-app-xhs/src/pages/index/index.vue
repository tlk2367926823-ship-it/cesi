<template>
  <view class="phone-frame">
    <view class="topbar">
      <view>
        <text class="eyebrow">深圳汇职驾校</text>
        <text class="title">AI 分享打卡工具</text>
      </view>
      <view class="source-pill">{{ getSourceLabel(campaign.source) }}</view>
    </view>

    <!-- Generating -->
    <view v-if="step === 'generating'" class="screen generating-screen">
      <view class="orbital-loader">
        <text class="loader-icon">AI</text>
      </view>
      <text class="gen-title">正在准备分享内容</text>
      <text class="gen-desc">图片和参考文案正在加载，马上就好。</text>

      <view class="progress-card">
        <view v-for="(item, index) in progressSteps" :key="item" :class="['progress-row', index <= loadingIndex ? 'active' : '']">
          <text class="progress-num">{{ index < loadingIndex ? '✓' : index + 1 }}</text>
          <text>{{ item }}</text>
        </view>
      </view>

      <view v-if="error" class="error-box">
        <text class="error-title">加载遇到问题</text>
        <text class="error-msg">{{ error }}</text>
        <button class="error-btn" @click="retryCurrentLoad">重新加载</button>
      </view>
    </view>

    <!-- The complete review and publishing flow stays on one page. -->
    <view v-if="step === 'result' && draft" class="screen result-screen">
      <view class="result-heading">
        <text class="result-kicker">分享内容已准备好</text>
        <text class="result-title">核对一下，就可以发布</text>
        <text class="result-desc">图片可单独保存；发布前请按你的真实体验修改文案。</text>
      </view>

      <view class="preview-card">
        <image :src="asset.url" mode="aspectFill" />
        <view class="asset-caption">
          <text>{{ asset.title }}</text>
          <view class="asset-actions">
            <button class="asset-btn" @click="downloadCurrentAsset">保存图片</button>
            <button class="asset-btn asset-btn-muted" @click="switchAsset">换一张</button>
          </view>
        </view>
      </view>

      <view class="draft-card">
        <view class="ai-disclosure">
          <view><text>参考文案 · 请结合真实体验修改</text><text class="ai-label">AI 辅助</text></view>
          <button class="edit-draft-button" @click="toggleDraftEditing">{{ editingDraft ? '完成修改' : '修改文案' }}</button>
        </view>
        <template v-if="editingDraft">
          <text class="field-label">分享标题</text>
          <input class="draft-title-input" :value="draft.title" maxlength="20" placeholder="请填写真实标题" @input="updateDraftTitle" />
          <text class="field-label">分享正文</text>
          <textarea class="draft-body-input" :value="draft.body" maxlength="1000" auto-height placeholder="说说你的真实体验" @input="updateDraftBody" />
        </template>
        <view v-else class="draft-preview">
          <text class="draft-preview-title">{{ draft.title }}</text>
          <text class="draft-preview-body">{{ draft.body }}</text>
        </view>
        <view class="tag-list">
          <text v-for="tag in draft.tags" :key="tag" class="tag-item">#{{ tag }}</text>
        </view>
        <view class="draft-meta">
          <text>{{ activityConfig.brandName }}</text>
          <text>{{ asset.tone }}</text>
        </view>
        <checkbox-group class="content-confirmation" @change="handleContentConfirmation">
          <label class="confirmation-label">
            <checkbox value="confirmed" :checked="contentConfirmed" color="#167454" />
            <text>我已核对以上内容，确认符合我的真实体验。</text>
          </label>
        </checkbox-group>
      </view>

      <view class="action-row">
        <button class="secondary-button" @click="copyDraft">
          <text>{{ copied ? '已复制文案' : '复制文案' }}</text>
        </button>
        <button class="secondary-button" @click="handleGenerate">
          <text>换一版文案</text>
        </button>
      </view>

      <view class="publish-card">
        <view class="publish-card-heading">
          <text class="publish-mark">小</text>
          <view>
            <text class="publish-card-title">发布到小红书</text>
            <text class="publish-card-desc">不会自动保存图片，最终发布由你确认</text>
          </view>
        </view>
        <!-- #ifdef MP-XHS -->
        <post-note-button
          v-if="canPublish"
          class="xhs-sdk-step"
          :title="draft?.title"
          :content="noteContent"
          :media-info="mediaInfoJson"
          :tags="draft?.tags?.join(',')"
          @click="copyDraft"
          @success="onPostNoteSuccess"
          @error="onPostNoteError"
        >
          <text>确认内容并发布</text>
          <text>›</text>
        </post-note-button>
        <button v-else class="xhs-sdk-step xhs-sdk-disabled" @click="showConfirmationHint">
          <text>{{ contentComplete ? '请先勾选内容确认' : '请先完善分享内容' }}</text>
        </button>
        <!-- #endif -->
        <!-- #ifdef H5 -->
        <button class="primary-button" :disabled="!canPublish" @click="handleGoToPublish">
          <text>复制文案并打开小红书</text>
          <text>›</text>
        </button>
        <!-- #endif -->
        <!-- #ifdef MP-WEIXIN -->
        <button class="primary-button" :disabled="!canPublish" @click="handleMiniProgramPublish">
          <text>复制文案，下一步</text>
          <text>›</text>
        </button>
        <!-- #endif -->
      </view>

      <view v-if="publishMessage" class="publish-message">{{ publishMessage }}</view>
    </view>

    <!-- #ifdef MP-WEIXIN -->
    <view v-if="step === 'publish' && draft" class="screen publish-screen">
      <view class="publish-hero">
        <text class="publish-hero-title">文案已经复制</text>
        <text class="publish-hero-desc">需要图片时，请返回上一页单独点击“保存图片”，然后打开小红书完成发布。</text>
      </view>
      <button class="secondary-button" @click="step = 'result'">返回分享内容</button>
    </view>
    <!-- #endif -->

    <!-- #ifdef H5 -->
    <view v-if="step === 'publish' && draft" class="screen publish-screen">
      <view class="publish-hero">
        <text class="publish-hero-title">正在打开小红书</text>
        <text class="publish-hero-desc">文案已经复制。如未自动打开，请返回后再次点击发布按钮。</text>
      </view>
      <button class="secondary-button" @click="step = 'result'">返回分享内容</button>
    </view>
    <!-- #endif -->
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { activityConfig, getSourceLabel } from '../../activityConfig'
import { mockAssets, selectAsset } from '../../mockAssets'
import { clearShareState, saveShareState } from '../../utils/localState'
import { generateShareDraft } from '../../utils/qwen'
import { CopyPublisher } from '../../utils/publishers'
// #ifdef H5
import { DeeplinkPublisher } from '../../utils/publishers'
// #endif
import type { AppStep, MockAsset, ShareDraft } from '../../types'

const progressSteps = ['读取内容入口', '准备记录字段', '匹配现场素材', '打开编辑草稿']
const handoffApiUrl = 'https://papaya-manatee-1a0d8b.netlify.app/.netlify/functions/share-handoff'
const handoffIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const entrySource = ref('qrcode')
const campaign = computed(() => ({
  source: entrySource.value,
  campaign: 'huizhi-share',
}))

const step = ref<AppStep>('generating')
const draft = ref<ShareDraft | null>(null)
const asset = ref<MockAsset>(mockAssets[0])
const assetCursor = ref(0)
const loadingIndex = ref(0)
const error = ref('')
const copied = ref(false)
const publishMessage = ref('')
const contentConfirmed = ref(false)
const pendingHandoffId = ref('')
const editingDraft = ref(false)

const contentComplete = computed(() => Boolean(
  (draft.value?.title.trim().length ?? 0) >= 2
  && (draft.value?.body.trim().length ?? 0) >= 20,
))
const canPublish = computed(() => Boolean(
  contentConfirmed.value
  && contentComplete.value,
))

const publishBody = computed(() => {
  if (!draft.value) return ''
  return `AI 辅助整理｜内容已由本人核对\n\n${draft.value.body.trim()}`
})

const noteContent = computed(() => {
  if (!draft.value) return ''
  return `${publishBody.value}\n\n${draft.value.tags.map((t) => `#${t}`).join(' ')}`
})

const uploadedImageUrl = ref('')

const mediaInfoJson = computed(() => {
  const url = uploadedImageUrl.value || asset.value.url
  if (!url) return ''
  return JSON.stringify({ image_resources: [{ url }] })
})

function getQueryValue(query: Record<string, unknown>, key: string) {
  const value = query[key]
  return Array.isArray(value) ? String(value[0] || '') : String(value || '')
}

function textValue(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function isSafeImageUrl(value: string) {
  if (!/^https:\/\/[^\s/?#]+(?:[/?#]|$)/i.test(value)) return false
  const authority = value.slice('https://'.length).split(/[/?#]/, 1)[0]
  return Boolean(authority)
    && !authority.includes('@')
    && !/\.(?:svg|html?|js|json|pdf|mp4|mov|gif)(?:[?#]|$)/i.test(value)
}

function requestHandoff(handoffId: string): Promise<any> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${handoffApiUrl}?id=${encodeURIComponent(handoffId)}`,
      method: 'GET',
      timeout: 12000,
      success(response) {
        const data = response.data as any
        if (response.statusCode < 200 || response.statusCode >= 300 || !data?.ok) {
          reject(new Error(textValue(data?.message, 120) || '没有找到这份分享草稿'))
          return
        }
        resolve(data)
      },
      fail(requestError) {
        reject(new Error(requestError.errMsg?.includes('timeout')
          ? '连接超时，请返回活动页重试'
          : '暂时无法读取分享草稿，请检查网络后重试'))
      },
    })
  })
}

function applyHandoffResponse(data: any, handoffId: string) {
  const title = textValue(data?.title, 20)
  const body = textValue(data?.body, 1000)
  const imageUrl = textValue(data?.imageUrl, 2048)
  const tags = Array.isArray(data?.tags)
    ? data.tags.map((tag: unknown) => textValue(tag, 24)).filter(Boolean).slice(0, 8)
    : []
  const expiresAt = Date.parse(String(data?.expiresAt || ''))

  if (data?.handoffId !== handoffId || !title || !body || !tags.length
      || !isSafeImageUrl(imageUrl) || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error('分享草稿内容无效或已过期，请返回活动页重新生成')
  }

  draft.value = {
    title,
    body,
    tags,
    materialType: 'image',
    style: 'real_experience',
    cta: '',
  }
  asset.value = {
    id: `handoff-${handoffId}`,
    type: 'image',
    title: '活动页已准备素材',
    keywords: [],
    url: imageUrl,
    tone: '来自活动页',
  }
  entrySource.value = ['nfc', 'qrcode', 'qr', 'direct'].includes(String(data?.source))
    ? String(data.source)
    : 'qrcode'
  uploadedImageUrl.value = imageUrl
  copied.value = false
  contentConfirmed.value = false
  editingDraft.value = false
  publishMessage.value = '文案和图片已从活动页带入，请核对真实内容后继续。'
  saveShareState({ draft: draft.value, asset: asset.value })
  step.value = 'result'
}

async function loadHandoffDraft(handoffId: string) {
  if (!handoffIdPattern.test(handoffId)) {
    step.value = 'generating'
    error.value = '分享草稿编号无效，请返回活动页重新打开'
    return
  }

  pendingHandoffId.value = handoffId
  step.value = 'generating'
  error.value = ''
  loadingIndex.value = 0
  const timer = setInterval(() => {
    loadingIndex.value = Math.min(loadingIndex.value + 1, progressSteps.length - 1)
  }, 520)

  try {
    applyHandoffResponse(await requestHandoff(handoffId), handoffId)
  } catch (loadError) {
    error.value = loadError instanceof Error ? loadError.message : '暂时无法读取分享草稿'
  } finally {
    clearInterval(timer)
  }
}

function retryCurrentLoad() {
  if (pendingHandoffId.value) {
    void loadHandoffDraft(pendingHandoffId.value)
    return
  }
  void handleGenerate()
}

function tryApplyHandoffDraft(query: Record<string, unknown>) {
  const rawDraft = getQueryValue(query, 'draft') || getQueryValue(query, 'xhsDraft')
  if (!rawDraft) return false

  try {
    let parsed: any
    try {
      parsed = JSON.parse(rawDraft)
    } catch {
      parsed = JSON.parse(decodeURIComponent(rawDraft))
    }
    const nextDraft: ShareDraft = {
      title: String(parsed.title || '').slice(0, 24) || '分享体验',
      body: String(parsed.body || ''),
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).filter(Boolean).slice(0, 8) : [],
      materialType: 'image',
      style: 'real_experience',
      cta: '',
    }

    if (!nextDraft.body) return false

    draft.value = nextDraft
    const firstAsset = Array.isArray(parsed.assets) ? String(parsed.assets[0] || '') : ''
    if (firstAsset) {
      asset.value = {
        id: 'handoff-asset',
        type: 'image',
        title: '活动页已准备素材',
        keywords: [],
        url: firstAsset,
        tone: '来自活动页',
      }
    }
    copied.value = false
    contentConfirmed.value = false
    editingDraft.value = false
    uploadedImageUrl.value = firstAsset || ''
    publishMessage.value = '内容已从活动页带入，请先核对并确认内容真实。'
    step.value = 'result'
    return true
  } catch (err) {
    console.log('[handoff-draft] parse failed', err)
    return false
  }
}

onLoad((query) => {
  const normalizedQuery = (query || {}) as Record<string, unknown>
  const handoffId = getQueryValue(normalizedQuery, 'handoffId')
  if (handoffId) {
    void loadHandoffDraft(handoffId)
    return
  }
  if (!tryApplyHandoffDraft(normalizedQuery)) {
    void handleGenerate()
  }
})

clearShareState()

function getDownloadName(url: string) {
  const cleanUrl = url.split('?')[0]
  return cleanUrl.split('/').pop() || 'huizhi-share.png'
}

async function handleGenerate() {
  step.value = 'generating'
  error.value = ''
  copied.value = false
  loadingIndex.value = 0

  const timer = setInterval(() => {
    loadingIndex.value = Math.min(loadingIndex.value + 1, progressSteps.length - 1)
  }, 520)

  try {
    const generated = await generateShareDraft(campaign.value)
    const selected = selectAsset(generated, 0)
    draft.value = generated
    asset.value = selected
    assetCursor.value = 0
    contentConfirmed.value = false
    editingDraft.value = false
    saveShareState({ draft: generated, asset: selected })
    setTimeout(() => { step.value = 'result' }, 450)
  } catch (err) {
    error.value = err instanceof Error ? err.message : '生成失败，请稍后重试'
  } finally {
    clearInterval(timer)
  }
}

async function copyDraft() {
  if (!draft.value) return
  if (!ensureContentReady()) return
  const publisher = new CopyPublisher()
  const result = await publisher.publish({
    title: draft.value.title,
    body: publishBody.value,
    tags: draft.value.tags,
    assets: [asset.value.url],
  })
  copied.value = result.success
}

function updateDraftTitle(event: any) {
  if (!draft.value) return
  draft.value.title = String(event.detail?.value || '').slice(0, 20)
  contentConfirmed.value = false
  saveShareState({ draft: draft.value, asset: asset.value })
}

function toggleDraftEditing() {
  editingDraft.value = !editingDraft.value
}

function updateDraftBody(event: any) {
  if (!draft.value) return
  draft.value.body = String(event.detail?.value || '').slice(0, 1000)
  contentConfirmed.value = false
  saveShareState({ draft: draft.value, asset: asset.value })
}

function handleContentConfirmation(event: any) {
  const checked = Array.isArray(event.detail?.value) && event.detail.value.includes('confirmed')
  if (!checked) {
    contentConfirmed.value = false
    return
  }
  if (!contentComplete.value) {
    contentConfirmed.value = false
    uni.showToast({ title: '请填写标题和至少20字的真实记录', icon: 'none' })
    return
  }
  contentConfirmed.value = true
}

function showConfirmationHint() {
  uni.showToast({ title: contentComplete.value ? '请先勾选内容确认' : '请先填写完整真实记录', icon: 'none' })
}

function ensureContentReady() {
  if (canPublish.value) return true
  showConfirmationHint()
  return false
}

function switchAsset() {
  if (!draft.value) return
  const nextCursor = assetCursor.value + 1
  const nextAsset = selectAsset(draft.value, nextCursor)
  asset.value = nextAsset
  assetCursor.value = nextCursor
  saveShareState({ draft: draft.value, asset: nextAsset })
}

function downloadCurrentAsset() {
  // #ifdef H5
  const link = document.createElement('a')
  link.href = asset.value.url
  link.download = getDownloadName(asset.value.url)
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  // #endif
  // #ifdef MP-WEIXIN
  uni.downloadFile({
    url: asset.value.url,
    success: (res) => {
      uni.saveImageToPhotosAlbum({
        filePath: res.tempFilePath,
        fail: () => {
          uni.showToast({ title: '保存失败，请手动保存', icon: 'none' })
        },
      })
    },
  })
  // #endif
  // #ifdef MP-XHS
  uni.downloadFile({
    url: asset.value.url,
    success: (res) => {
      uni.saveImageToPhotosAlbum({
        filePath: res.tempFilePath,
        success: () => {
          uni.showToast({ title: '图片已保存到相册', icon: 'none' })
        },
        fail: () => {
          uni.showToast({ title: '保存失败，请检查相册权限', icon: 'none' })
        },
      })
    },
    fail: () => {
      uni.showToast({ title: '图片下载失败，请重试', icon: 'none' })
    },
  })
  // #endif
}

// #ifdef H5
function getPayload() {
  if (!draft.value) return null
  return {
    title: draft.value.title,
    body: publishBody.value,
    tags: draft.value.tags,
    assets: [asset.value.url],
  }
}

async function openRedbook() {
  const payload = getPayload()
  if (!payload) return
  const result = await new DeeplinkPublisher().publish(payload)
  publishMessage.value = result.message || ''
}

async function handleGoToPublish() {
  if (!draft.value) return
  if (!ensureContentReady()) return
  await copyDraft()
  await openRedbook()
  step.value = 'publish'
}

// #endif

// #ifdef MP-WEIXIN
async function handleMiniProgramPublish() {
  if (!draft.value) return
  if (!ensureContentReady()) return
  await copyDraft()
  publishMessage.value = '文案已复制。需要图片时，请单独点击上方“保存图片”。'
  step.value = 'publish'
}
// #endif

// #ifdef MP-XHS
function onPostNoteSuccess(e: any) {
  console.log('[post-note-button] success', JSON.stringify(e))
  publishMessage.value = '已调起小红书官方发布流程，请按页面提示确认发布。'
  uni.showToast({ title: '正在打开发布流程', icon: 'none' })
}

function onPostNoteError(e: any) {
  console.log('[post-note-button] error', JSON.stringify(e))
  const msg = e.detail?.errMsg || e.errMsg || '发布失败'
  uni.showToast({ title: msg, icon: 'none' })
}
// #endif

</script>

<style>
.phone-frame {
  width: 100%;
  min-height: 100vh;
  background: #fbf8f0;
  position: relative;
  overflow: hidden;
}

.topbar {
  height: 78px;
  padding: 18px 20px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.topbar .title {
  display: block;
  margin-top: 3px;
  font-size: 17px;
  font-weight: bold;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  color: #64716a;
  font-size: 12px;
  font-weight: 700;
}

.source-pill {
  flex: 0 0 auto;
  padding: 8px 10px;
  border-radius: 999px;
  color: #17201b;
  background: #e0ff6c;
  font-size: 12px;
  font-weight: 800;
}

.screen {
  padding: 0 20px 32px;
  animation: enter 360ms ease both;
}

@keyframes enter {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}

.hero-media {
  position: relative;
  overflow: hidden;
  border-radius: 28px;
  aspect-ratio: 3 / 4;
  max-height: 448px;
  background: #17201b;
}

.hero-media image {
  width: 100%;
  height: 100%;
}

.hero-badge {
  position: absolute;
  left: 14px;
  bottom: 14px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 11px;
  border-radius: 999px;
  color: #17201b;
  background: rgba(251, 248, 240, 0.92);
  font-size: 13px;
  font-weight: 800;
}

.hero-copy {
  margin-top: 20px;
}

.hero-title {
  display: block;
  color: #17201b;
  font-size: 30px;
  line-height: 1.1;
  font-weight: bold;
}

.hero-desc {
  display: block;
  margin-top: 12px;
  color: #64716a;
  font-size: 15px;
  line-height: 1.65;
}

.benefit-grid {
  margin-top: 18px;
  display: flex;
  gap: 8px;
}

.benefit-grid > view {
  flex: 1;
  min-width: 0;
  padding: 14px 10px;
  border: 1px solid rgba(23, 32, 27, 0.08);
  border-radius: 16px;
  background: #ffffff;
}

.benefit-title {
  display: block;
  text-align: center;
  font-size: 15px;
  font-weight: bold;
}

.benefit-desc {
  display: block;
  text-align: center;
  margin-top: 4px;
  color: #7c877f;
  font-size: 11px;
  line-height: 1.3;
}

.info-panel,
.rule-panel {
  margin-top: 14px;
  padding: 15px;
  border: 1px solid rgba(23, 32, 27, 0.08);
  border-radius: 18px;
  background: #ffffff;
}

.panel-title {
  display: block;
  margin-bottom: 10px;
  color: #17201b;
  font-size: 14px;
  font-weight: 900;
}

.info-row {
  min-height: 34px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: #3f4a43;
  font-size: 13px;
  font-weight: 700;
}

.info-num {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #17201b;
  background: #e0ff6c;
  font-size: 12px;
  font-weight: 900;
}

.rule-item {
  display: block;
  margin-top: 8px;
  color: #6d7871;
  font-size: 12px;
  line-height: 1.5;
}

.generating-screen {
  min-height: 660px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.orbital-loader {
  width: 92px;
  height: 92px;
  margin-bottom: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #e0ff6c;
  box-shadow: 0 18px 44px rgba(95, 128, 30, 0.18);
}

.loader-icon {
  font-size: 24px;
  font-weight: 900;
  letter-spacing: 0;
  animation: breathe 900ms ease-in-out infinite alternate;
}

@keyframes breathe {
  to { transform: scale(1.08); opacity: 0.72; }
}

.result-heading {
  padding: 10px 2px 18px;
}

.result-kicker {
  display: block;
  color: #2e7d32;
  font-size: 12px;
  font-weight: 800;
}

.result-title {
  display: block;
  margin-top: 7px;
  color: #17201b;
  font-size: 27px;
  line-height: 1.18;
  font-weight: 900;
}

.result-desc {
  display: block;
  margin-top: 9px;
  color: #64716a;
  font-size: 13px;
  line-height: 1.6;
}

.gen-title {
  display: block;
  color: #17201b;
  font-size: 30px;
  line-height: 1.1;
  font-weight: bold;
}

.gen-desc {
  display: block;
  margin-top: 12px;
  color: #64716a;
  font-size: 15px;
  line-height: 1.65;
}

.progress-card,
.draft-card,
.publish-steps {
  margin-top: 22px;
  padding: 16px;
  border: 1px solid rgba(23, 32, 27, 0.08);
  border-radius: 22px;
  background: #ffffff;
}

.progress-row {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: 42px;
  color: #8a948d;
  font-size: 14px;
  font-weight: 700;
}

.progress-num {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #eef1ea;
  font-size: 12px;
}

.progress-row.active {
  color: #17201b;
}

.progress-row.active .progress-num {
  background: #e0ff6c;
}

.error-box {
  margin-top: 18px;
  padding: 14px;
  border-radius: 18px;
  color: #8c2d20;
  background: #fff0ed;
}

.error-title {
  display: block;
  font-weight: bold;
}

.error-msg {
  display: block;
  margin-top: 4px;
  font-size: 13px;
}

.error-btn {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  color: #ffffff;
  background: #17201b;
  border: 0;
  font-size: 14px;
}

.preview-card {
  overflow: hidden;
  border: 1px solid rgba(23, 32, 27, 0.08);
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 12px 30px rgba(23, 32, 27, 0.06);
}

.preview-card image {
  width: 100%;
  aspect-ratio: 3 / 4;
  max-height: 390px;
  display: block;
}

.asset-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  color: #27332c;
  font-size: 13px;
  font-weight: 800;
}

.asset-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  min-height: 36px;
  border-radius: 10px;
  color: #203128;
  background: #f1f5ee;
  font-size: 12px;
  font-weight: 800;
  border: 0;
}

.asset-btn-muted {
  color: #526058;
  background: #f7f8f4;
}

.asset-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.ai-disclosure {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  color: #315742;
  background: #edf6f1;
  font-size: 12px;
  font-weight: 800;
}

.ai-disclosure > view {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ai-label {
  color: #5e7567;
  font-size: 10px;
}

.edit-draft-button {
  min-height: 34px;
  margin: 0;
  padding: 0 11px;
  flex: 0 0 auto;
  border: 1px solid rgba(49, 87, 66, 0.12);
  border-radius: 10px;
  color: #315742;
  background: #ffffff;
  font-size: 11px;
  font-weight: 800;
  line-height: 34px;
}

.draft-preview {
  padding: 17px 2px 4px;
}

.draft-preview-title,
.draft-preview-body {
  display: block;
}

.draft-preview-title {
  color: #17201b;
  font-size: 21px;
  line-height: 1.35;
  font-weight: 900;
}

.draft-preview-body {
  margin-top: 16px;
  color: #37453d;
  font-size: 14px;
  line-height: 1.85;
  white-space: pre-wrap;
}

.field-label {
  display: block;
  margin-top: 14px;
  color: #526058;
  font-size: 12px;
  font-weight: 800;
}

.draft-title-input,
.draft-body-input {
  width: 100%;
  box-sizing: border-box;
  margin-top: 7px;
  padding: 12px;
  border: 1px solid rgba(23, 32, 27, 0.12);
  border-radius: 12px;
  color: #17201b;
  background: #ffffff;
}

.draft-title-input {
  min-height: 46px;
  font-size: 18px;
  font-weight: 800;
}

.draft-body-input {
  min-height: 168px;
  font-size: 14px;
  line-height: 1.68;
}

.content-confirmation {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(23, 32, 27, 0.08);
}

.confirmation-label {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: #526058;
  font-size: 12px;
  line-height: 1.55;
}

.confirmation-label checkbox {
  flex: 0 0 auto;
  transform: scale(0.82);
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.tag-item {
  padding: 7px 9px;
  border-radius: 999px;
  color: #415044;
  background: #eef1ea;
  font-size: 12px;
  font-weight: 700;
}

.draft-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.draft-meta text {
  padding: 7px 9px;
  border-radius: 10px;
  color: #64716a;
  background: #f5f6f1;
  font-size: 11px;
  font-weight: 800;
}

.action-row {
  display: flex;
  gap: 10px;
  margin-top: 12px;
}

.action-row button {
  flex: 1;
}

.draft-card {
  box-shadow: 0 12px 30px rgba(23, 32, 27, 0.045);
}

.publish-card {
  margin-top: 14px;
  padding: 16px;
  border: 1px solid rgba(255, 36, 66, 0.12);
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 12px 30px rgba(23, 32, 27, 0.045);
}

.publish-card-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.publish-mark {
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border-radius: 13px;
  color: #ffffff;
  background: #ff2442;
  font-size: 20px;
  font-weight: 900;
}

.publish-card-title,
.publish-card-desc {
  display: block;
}

.publish-card-title {
  color: #17201b;
  font-size: 16px;
  font-weight: 900;
}

.publish-card-desc {
  margin-top: 3px;
  color: #7a8580;
  font-size: 11px;
  line-height: 1.45;
}

.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 52px;
  border-radius: 16px;
  font-weight: 900;
  color: #17201b;
  background: #ffffff;
  border: 1px solid rgba(23, 32, 27, 0.08);
  font-size: 14px;
}

.publish-hero {
  margin-top: 92px;
  padding: 24px 0 10px;
}

.publish-icon {
  font-size: 36px;
  display: block;
  width: 60px;
  height: 60px;
  line-height: 60px;
  text-align: center;
  border-radius: 20px;
  background: #e0ff6c;
}

.publish-hero-title {
  display: block;
  margin-top: 12px;
  color: #17201b;
  font-size: 30px;
  line-height: 1.1;
  font-weight: bold;
}

.publish-hero-desc {
  display: block;
  margin-top: 12px;
  color: #64716a;
  font-size: 15px;
  line-height: 1.65;
}

.publish-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.publish-steps button {
  min-height: 58px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 8px;
  color: #17201b;
  background: transparent;
  text-align: left;
  font-weight: 800;
  font-size: 14px;
  border: 0;
}

.publish-steps button.recommended-step {
  padding: 0 12px;
  border-radius: 16px;
  color: #17201b;
  background: #e0ff6c;
}

.xhs-ready-card {
  margin-bottom: 12px;
  padding: 14px 16px;
  border-radius: 16px;
  color: #122018;
  background: linear-gradient(135deg, rgba(224, 255, 108, 0.3), rgba(255, 255, 255, 0.96));
  border: 1px solid rgba(77, 193, 45, 0.18);
}

.xhs-ready-title {
  display: block;
  margin-bottom: 5px;
  font-size: 16px;
  font-weight: 900;
}

.xhs-ready-desc {
  display: block;
  color: rgba(18, 32, 24, 0.68);
  font-size: 12px;
  line-height: 1.55;
}

.publish-card button.xhs-sdk-step,
.publish-card post-note-button.xhs-sdk-step {
  margin-bottom: 6px;
  padding: 0 14px;
  border-radius: 16px;
  color: #ffffff;
  background: #ff2442;
  font-size: 15px;
  font-weight: 900;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  justify-content: center;
  text-align: center;
  border: 0;
}

.publish-card button.xhs-sdk-disabled {
  justify-content: center;
  color: #7a8580;
  background: #eef1ef;
}

.publish-message {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  color: #425044;
  background: #eef1ea;
  font-size: 13px;
  line-height: 1.5;
}

.bottom-cta {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16px 20px calc(18px + env(safe-area-inset-bottom));
  background: linear-gradient(180deg, rgba(251, 248, 240, 0) 0%, #fbf8f0 28%);
}

.primary-button {
  width: 100%;
  min-height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 16px;
  font-weight: 900;
  color: #ffffff;
  background: #17201b;
  box-shadow: 0 18px 34px rgba(23, 32, 27, 0.18);
  border: 0;
  font-size: 16px;
}

.primary-button[disabled] {
  color: #7a8580;
  background: #dfe4e1;
  box-shadow: none;
}

/* #ifdef MP-WEIXIN */
page {
  background: #fbf8f0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #17201b;
  font-size: 14px;
}
/* #endif */
/* #ifdef MP-XHS */
page {
  background: #fbf8f0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #17201b;
  font-size: 14px;
}
/* #endif */

.loading-mask-inline {
  min-height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background: #eef1ea;
  color: #64716a;
  font-size: 14px;
  font-weight: 700;
}

/* #ifdef H5 */
body {
  margin: 0;
  min-width: 320px;
  min-height: 100vh;
  background: radial-gradient(circle at 14% 12%, rgba(217, 255, 102, 0.3), transparent 28%),
              linear-gradient(135deg, #f6f1e7 0%, #e7edf0 48%, #f7efe7 100%);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #17201b;
}

.app-shell {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  padding: 24px;
}

button {
  border: 0;
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
/* #endif */
</style>
