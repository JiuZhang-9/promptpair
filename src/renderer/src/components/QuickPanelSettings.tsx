import React, { useEffect, useRef, useState } from 'react'
import type { QuickPanelStatus } from '../../../shared/types'
import { useStore } from '../store'
import { Toggle } from './ui'

function Row({
  label,
  desc,
  children
}: {
  label: string
  desc?: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div className="set-row">
      <div className="set-label">
        <div>{label}</div>
        {desc && <small>{desc}</small>}
      </div>
      <div className="set-ctl">{children}</div>
    </div>
  )
}

function displayAccel(accel: string): string {
  return String(accel || '').replace(/\bSuper\b/gi, 'Win')
}

function keysHtml(accel: string): React.ReactNode {
  return displayAccel(accel)
    .split('+')
    .map((k, i) => (
      <React.Fragment key={i}>
        {i > 0 ? <span className="hk-plus">+</span> : null}
        <kbd className="kbd">{k}</kbd>
      </React.Fragment>
    ))
}

function keyName(k: string): string {
  if (k === ' ') return 'Space'
  if (k === 'Escape') return 'Esc'
  if (k === 'ArrowUp') return 'Up'
  if (k === 'ArrowDown') return 'Down'
  if (k === 'ArrowLeft') return 'Left'
  if (k === 'ArrowRight') return 'Right'
  if (k === 'Delete') return 'Del'
  if (k.length === 1) return k.toUpperCase()
  return k
}

const RESERVED = new Set([
  'super+l',
  'super+d',
  'super+e',
  'super+r',
  'super+x',
  'super+i',
  'super+a',
  'super+s',
  'super+v',
  'alt+tab',
  'alt+f4',
  'ctrl+alt+del',
  'ctrl+shift+esc',
  'ctrl+alt+esc'
])

export default function QuickPanelSettings(): React.ReactElement {
  const config = useStore((s) => s.config)
  const applyConfig = useStore((s) => s.applyConfig)
  const toast = useStore((s) => s.toast)
  const askConfirm = useStore((s) => s.askConfirm)
  const panel = useStore((s) => s.panel)
  const [status, setStatus] = useState<QuickPanelStatus | null>(null)
  const [recording, setRecording] = useState<'search' | 'capture' | null>(null)
  const [recordPreview, setRecordPreview] = useState('')
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const recordingRef = useRef<'search' | 'capture' | null>(null)
  const preparingRef = useRef(false)
  const recordingPausedRef = useRef(false)
  recordingRef.current = recording
  preparingRef.current = preparing

  const refreshStatus = async (): Promise<void> => {
    try {
      setStatus(await window.pp.quickPanelStatus())
    } catch {
      /* ignore */
    }
  }

  const restorePause = async (wasPaused: boolean): Promise<void> => {
    try {
      setStatus(await window.pp.quickPanelSetPaused(wasPaused))
    } catch {
      /* ignore */
    }
  }

  const cancelRecording = async (): Promise<void> => {
    setRecording(null)
    setRecordPreview('')
    setError('')
    setPreparing(false)
    await restorePause(recordingPausedRef.current)
  }

  const startRecording = async (which: 'search' | 'capture'): Promise<void> => {
    if (preparingRef.current) return
    if (recordingRef.current === which) {
      await cancelRecording()
      return
    }
    if (recordingRef.current) await cancelRecording()
    setError('')
    setRecordPreview('')
    setPreparing(true)
    // 录制期间必须先注销全局键，否则按 Shift+F5/F6 会直接打开面板，录制器收不到
    recordingPausedRef.current = !!status?.paused
    await restorePause(true)
    setRecording(which)
    setPreparing(false)
  }

  useEffect(() => {
    void refreshStatus()
    const off = window.pp.on('quickPanel:status', (s: QuickPanelStatus) => setStatus(s))
    return off
  }, [])

  /* 设置面板关闭 / 组件卸载时，别把快捷键留在暂停状态 */
  useEffect(() => {
    if (panel === 'settings') return
    if (!recordingRef.current && !preparingRef.current) return
    setRecording(null)
    setRecordPreview('')
    setError('')
    setPreparing(false)
    recordingRef.current = null
    preparingRef.current = false
    void restorePause(recordingPausedRef.current)
  }, [panel])

  useEffect(() => {
    return () => {
      if (recordingRef.current || preparingRef.current) {
        void window.pp.quickPanelSetPaused(recordingPausedRef.current)
      }
    }
  }, [])

  /* 按键录制：挂在 window 捕获阶段，抢在主窗口快捷键处理之前 */
  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.isComposing || e.keyCode === 229) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        void cancelRecording()
        return
      }
      const mods: string[] = []
      if (e.ctrlKey) mods.push('Ctrl')
      if (e.altKey) mods.push('Alt')
      if (e.shiftKey) mods.push('Shift')
      if (e.metaKey) mods.push('Super')
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) || !mods.length) {
        setRecordPreview(
          mods.length ? mods.join(' + ') + ' + …' : '需要至少一个修饰键（Ctrl / Alt / Shift / Win）'
        )
        return
      }
      const accel = mods.concat(keyName(e.key)).join('+')
      if (RESERVED.has(accel.toLowerCase())) {
        setError('这是 Windows 系统保留组合，换一个')
        return
      }
      const other = recording === 'search' ? status?.hotkeys.capture : status?.hotkeys.search
      if (other && accel.toLowerCase() === displayAccel(other).toLowerCase()) {
        setError('取用和录入不能使用同一个组合')
        return
      }
      const which = recording
      const wasPaused = recordingPausedRef.current
      setRecording(null)
      setRecordPreview('')
      setError('')
      setPreparing(true)
      void (async () => {
        try {
          // 先临时恢复注册，让主进程能验证新组合是否被占用
          await restorePause(false)
          const base = status?.hotkeys || {
            search: config.quickPanelHotkey,
            capture: config.quickPanelCaptureHotkey
          }
          const next = {
            search: which === 'search' ? accel : base.search,
            capture: which === 'capture' ? accel : base.capture
          }
          const r = await window.pp.quickPanelSetHotkeys(next)
          setStatus(r.status)
          if (!r.ok) {
            setError(r.error || '快捷键注册失败')
            return
          }
          toast('快捷键已更新：' + displayAccel(accel), 'ok')
        } finally {
          if (wasPaused) await restorePause(true)
          setPreparing(false)
        }
      })()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, status, config.quickPanelHotkey, config.quickPanelCaptureHotkey, toast])

  const enabled = !!config.quickPanelEnabled
  const paused = !!status?.paused
  const recordingHotkey = !!recording || preparing
  const ok = !!status?.enabled && !paused && status.search.ok && status.capture.ok
  const statusText = recordingHotkey
    ? '录制中（快捷键已暂停）'
    : !status
      ? '检查中…'
      : !status.enabled
        ? '未开启'
        : paused
          ? '已暂停'
          : !status.search.ok || !status.capture.ok
            ? '快捷键被占用'
            : '运行中'
  const statusClass = recordingHotkey
    ? 'warn'
    : !status
      ? 'warn'
      : !status.enabled
        ? 'warn'
        : paused
          ? 'warn'
          : !status.search.ok || !status.capture.ok
            ? 'err'
            : 'ok'

  const toggleEnabled = (next: boolean): void => {
    if (!next) {
      void applyConfig({ quickPanelEnabled: false }).then(() => void refreshStatus())
      return
    }
    askConfirm({
      title: '开启快速面板？',
      message:
        'Shift+F5 / Shift+F6 会覆盖 Chrome 硬刷新、PowerPoint 从当前页放映、VS Code 停止调试的相同快捷键。\n\n' +
        '开启后关闭窗口会留在托盘，快捷键才能继续工作。随时可以在托盘里暂停。',
      confirmLabel: '开启',
      onConfirm: async () => {
        await applyConfig({ quickPanelEnabled: true, minimizeToTray: true })
        await refreshStatus()
        const s = await window.pp.quickPanelStatus()
        if (!s.search.ok || !s.capture.ok) {
          toast(s.search.error || s.capture.error || '快捷键注册失败，请改键', 'err')
        } else {
          toast('快速面板已开启', 'ok')
        }
      }
    })
  }

  const commitPreset = async (search: string, capture: string): Promise<void> => {
    const r = await window.pp.quickPanelSetHotkeys({ search, capture })
    setStatus(r.status)
    if (!r.ok) {
      toast(r.error || '快捷键注册失败', 'err')
      return
    }
    setError('')
    toast('快捷键已更新：' + displayAccel(search) + ' / ' + displayAccel(capture), 'ok')
  }

  return (
    <div className="set-group" id="set-quick">
      <div className="set-group-title">
        快速面板
        <span className={'qp-set-status ' + statusClass}>{statusText}</span>
      </div>

      <Row
        label="启用快速面板"
        desc="任意软件里 Shift+F5 取用、Shift+F6 录入；开启后关闭主窗口会留在托盘"
      >
        <Toggle label="" checked={enabled} onChange={(v) => toggleEnabled(v)} />
      </Row>

      <div className="qp-panel-hint">
        拖动面板顶栏可以移动，拖边缘可以缩放；位置和大小会自动记住。
      </div>

      <Row label="取用快捷键" desc="呼出搜索面板；选中后 Enter 复制，回到当前软件 Ctrl+V">
        <div className={'qp-hk-ctl' + (recording === 'search' ? ' rec' : '')}>
          <div className="qp-hk-keys">
            {recording === 'search' ? (
              <span className="qp-rec">{recordPreview || '按下新的组合键…'}</span>
            ) : (
              keysHtml(status?.hotkeys.search || config.quickPanelHotkey)
            )}
          </div>
          <button
            type="button"
            className="btn small"
            disabled={preparing}
            onClick={() => void startRecording('search')}
          >
            {preparing ? '准备中…' : recording === 'search' ? '取消' : '修改'}
          </button>
        </div>
      </Row>

      <Row label="录入快捷键" desc="呼出录入面板；自动读取剪贴板文本">
        <div className={'qp-hk-ctl' + (recording === 'capture' ? ' rec' : '')}>
          <div className="qp-hk-keys">
            {recording === 'capture' ? (
              <span className="qp-rec">{recordPreview || '按下新的组合键…'}</span>
            ) : (
              keysHtml(status?.hotkeys.capture || config.quickPanelCaptureHotkey)
            )}
          </div>
          <button
            type="button"
            className="btn small"
            disabled={preparing}
            onClick={() => void startRecording('capture')}
          >
            {preparing ? '准备中…' : recording === 'capture' ? '取消' : '修改'}
          </button>
        </div>
      </Row>

      {error ? <div className="qp-hk-error">{error}</div> : null}

      <div className="qp-hk-warn">
        <b>会覆盖其他软件的相同快捷键</b>
        Shift+F5 同时是 Chrome 硬刷新、PowerPoint 从当前页放映、VS Code 停止调试；Shift+F6 是
        PowerPoint 切换窗格。PromptPair 常驻时这些功能会失效；可以改键，或在托盘里暂停。
      </div>

      <div className="qp-hk-actions">
        <button
          type="button"
          className="btn small"
          onClick={() => void commitPreset('Super+Shift+F5', 'Super+Shift+F6')}
        >
          低冲突预设 Win+Shift+F5/F6
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => void commitPreset('Shift+F5', 'Shift+F6')}
        >
          恢复默认
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!enabled}
          onClick={() => void window.pp.quickPanelShow('search')}
        >
          预览取用
        </button>
        <button
          type="button"
          className="btn small"
          disabled={!enabled}
          onClick={() => void window.pp.quickPanelShow('capture')}
        >
          预览录入
        </button>
        <span className="qp-hk-note">
          {enabled
            ? recordingHotkey
              ? '录制中，快捷键暂时停用'
              : paused
                ? '已暂停，托盘仍可打开'
                : ok
                  ? '快捷键已注册'
                  : '注册失败时，托盘里的入口仍可用'
            : '开启后生效'}
        </span>
      </div>

      <Row label="暂停全局快捷键" desc="把 Shift+F5/F6 还给其他软件；托盘菜单仍可打开面板">
        <Toggle
          label=""
          checked={paused}
          disabled={!enabled}
          onChange={(v) => {
            void window.pp.quickPanelSetPaused(v).then((s) => {
              setStatus(s)
              toast(v ? '已暂停全局快捷键' : '已恢复全局快捷键', v ? 'info' : 'ok')
            })
          }}
        />
      </Row>

      <Row
        label="填入当前输入框（实验）"
        desc="隐藏面板后模拟 Ctrl+V；部分管理员权限窗口不接受，失败时内容仍在剪贴板"
      >
        <Toggle
          label=""
          checked={config.quickPanelAutoPaste !== false}
          onChange={(v) => void applyConfig({ quickPanelAutoPaste: v })}
        />
      </Row>

      <Row label="失焦自动收起" desc="点击面板外面时隐藏；录入草稿会保留">
        <Toggle
          label=""
          checked={config.quickPanelCloseOnBlur}
          onChange={(v) => void applyConfig({ quickPanelCloseOnBlur: v })}
        />
      </Row>
    </div>
  )
}
