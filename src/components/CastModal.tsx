'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { ChevronDown, ChevronRight, Loader2, MonitorPlay, Radio, RefreshCw, Search, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Field } from '@ui-sdk/react/field';

import { castCurrentVideo, isCastSupported } from '@/lib/cast';
import {
  castToDlnaDevice,
  DlnaDevice,
  getDlnaServerBase,
  scanDlnaDevices,
  setDlnaServerBase,
} from '@/lib/dlna';
import { MiniMqtt } from '@/lib/mqtt';
import { useLanguage } from '@/contexts/LanguageContext';
import { GlassButton } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';

interface CastModalProps {
  open: boolean;
  onClose: () => void;
  getVideo?: () => HTMLVideoElement | undefined;
  buildCastTarget: () => { url: string; title: string; kind?: string } | null;
}

export default function CastModal({
  open,
  onClose,
  getVideo,
  buildCastTarget,
}: CastModalProps) {
  const { t } = useLanguage();

  const [serverBase, setServerBase] = useState('');
  const [devices, setDevices] = useState<DlnaDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [castingTo, setCastingTo] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 系统投屏在 Android WebView 里一般不可用：打开时先检测，
  // 不可用就直接告诉用户改用手机遥控电视，不留一个点了没反应的死按钮。
  const [systemCastSupported, setSystemCastSupported] = useState(false);
  // DLNA 是高级/可选路径，默认收起，不抢手机遥控电视的风头。
  const [dlnaOpen, setDlnaOpen] = useState(false);

  // 手机遥控电视（MQTT 信令，无需同一局域网）
  const [remoteCode, setRemoteCode] = useState('');
  const [remoteMqtt, setRemoteMqtt] = useState<MiniMqtt | null>(null);
  const [remoteState, setRemoteState] = useState<'idle' | 'connecting' | 'online'>('idle');
  const [remoteTvOnline, setRemoteTvOnline] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [remotePushed, setRemotePushed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setServerBase(getDlnaServerBase());
    setDevices([]);
    setStatus(null);
    setError(null);
    setCastingTo(null);
    setScanned(false);
    setRemotePushed(false);
    setSystemCastSupported(isCastSupported(getVideo?.()));
    // 不再自动扫描 DLNA：伴生服务只存在于本地部署，Cloudflare 部署上
    // 打开弹窗必报“服务不可用”，会误导用户以为投屏坏了。
    // DLNA 改为用户点“扫描”时才尝试；手机遥控电视（下方）开箱即用。
    return () => {
      // 关闭弹窗时断开遥控信令
      setRemoteMqtt((m) => {
        m?.close();
        return null;
      });
      setRemoteState('idle');
      setRemoteTvOnline(false);
      setRemoteError(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleScan = async () => {
    // 未配置服务地址时不发请求：默认地址是死的（公网域名:8899 不存在），
    // 扫了也一定失败，只会让用户以为投屏坏了。先请用户去配置。
    if (!serverBase.trim()) {
      setError(t('castDlnaNotConfigured'));
      setScanned(true);
      return;
    }
    setScanning(true);
    setError(null);
    setStatus(null);
    try {
      const list = await scanDlnaDevices();
      setDevices(list);
      if (list.length === 0) {
        setStatus(t('castNoDevices'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
      setScanned(true);
    }
  };

  const handleSaveServer = () => {
    try {
      setDlnaServerBase(serverBase);
      handleScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCast = async (device: DlnaDevice) => {
    const target = buildCastTarget();
    if (!target) {
      setError(t('castNoVideo'));
      return;
    }
    setCastingTo(device.friendlyName || device.udn);
    setError(null);
    setStatus(null);
    try {
      await castToDlnaDevice(device, target.url, target.title);
      setStatus(t('casting'));
      window.setTimeout(onClose, 600);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCastingTo(null);
    }
  };

  const handleSystemCast = () => {
    const video = getVideo?.();
    const result = castCurrentVideo(video);
    if (!result.ok && result.message) {
      setError(result.message);
    } else if (result.ok) {
      setStatus(t('casting'));
      window.setTimeout(onClose, 600);
    }
  };

  // ---- 手机遥控电视 ----
  const handleRemoteConnect = () => {
    const code = remoteCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setRemoteError(t('tvInvalidCode'));
      return;
    }
    setRemoteError(null);
    remoteMqtt?.close();
    // 以配对码为 rendezvous key：手机与电视按同一码选同一 broker，必能相遇
    const mqtt = new MiniMqtt(undefined, code);
    mqtt.onMessage((topic, payload) => {
      if (topic !== `moontv/tv/${code}/status`) return;
      try {
        const s = JSON.parse(payload);
        setRemoteTvOnline(!!s.online);
      } catch {
        // 忽略
      }
    });
    mqtt.onConnect = () => {
      setRemoteState('online');
      mqtt.subscribe(`moontv/tv/${code}/status`);
      // 主动 ping 一下电视：电视会立即回一份 retained 在线状态，
      // 避免“电视先上线、手机后连接”时永远等不到状态广播
      mqtt.publish(
        `moontv/tv/${code}/cmd`,
        JSON.stringify({ type: 'ping' }),
      );
    };
    mqtt.connect();
    setRemoteMqtt(mqtt);
    setRemoteState('connecting');
  };

  const handleRemoteDisconnect = () => {
    remoteMqtt?.close();
    setRemoteMqtt(null);
    setRemoteState('idle');
    setRemoteTvOnline(false);
    setRemoteError(null);
  };

  const remoteSend = (cmd: Record<string, unknown>) => {
    const code = remoteCode.trim();
    if (!remoteMqtt || !/^\d{6}$/.test(code)) return;
    remoteMqtt.publish(`moontv/tv/${code}/cmd`, JSON.stringify(cmd));
  };

  const handlePushCurrent = () => {
    const target = buildCastTarget();
    if (!target) {
      setRemoteError(t('castNoVideo'));
      return;
    }
    const url =
      /^https?:\/\//i.test(target.url) && !target.url.startsWith('/')
        ? target.url
        : `${window.location.origin}${target.url.startsWith('/') ? '' : '/'}${target.url}`;
    remoteSend({
      type: 'play',
      url,
      title: target.title,
      kind: target.kind || (/\.m3u8?($|\?)/i.test(url) ? 'm3u8' : 'ts'),
    });
    setRemoteError(null);
    setRemotePushed(true);
  };

  return (
    <GlassDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <GlassDialogContent>
        {/* 标题 */}
        <div className='flex items-center justify-between'>
          <GlassDialogTitle className='flex items-center gap-2'>
            <MonitorPlay className='w-5 h-5 text-green-500' />
            {t('cast')}
          </GlassDialogTitle>
          <GlassButton
            size='sm'
            icon={<X />}
            aria-label={t('close')}
            onClick={onClose}
            className='w-8 !px-0'
          />
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto space-y-3'>
          {/* 系统投屏（AirPlay / Chromecast）：Android WebView 里一般不可用，
              检测到不支持就不放一个点了没反应的死按钮，改成一句话指引。 */}
          {systemCastSupported ? (
            <GlassButton
              onClick={handleSystemCast}
              material='tinted'
              className='w-full bg-green-600 text-white'
              icon={<Radio />}
            >
              {t('castSystem')}
            </GlassButton>
          ) : (
            <p className='rounded-xl bg-gray-50 dark:bg-gray-800/60 px-4 py-3 text-xs leading-relaxed text-gray-500 dark:text-gray-400'>
              {t('castSystemUnsupported')}
            </p>
          )}

          {/* 手机遥控电视（配对码信令）——开箱即用的投屏方式 */}
          <div className='rounded-xl bg-gray-50 dark:bg-gray-800/60 p-3 space-y-2 ring-1 ring-green-500/30'>
            <p className='text-xs font-medium text-gray-600 dark:text-gray-300 flex items-center gap-1.5'>
              <Smartphone className='w-4 h-4 text-green-500' />
              {t('tvRemote')}
            </p>
            <p className='text-xs text-gray-500 dark:text-gray-400 whitespace-pre-line leading-relaxed'>
              {t('tvRemoteSteps')}
            </p>
            {remoteState === 'idle' ? (
              <div className='flex items-center gap-2'>
                <Field name='pairCode' className='flex-1 min-w-0'>
                  <GlassInput
                    type='text'
                    value={remoteCode}
                    onValueChange={(v) =>
                      setRemoteCode(v.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder={t('tvPairCode')}
                    aria-label={t('tvPairCode')}
                    inputMode='numeric'
                    maxLength={6}
                    clearable={false}
                    className='w-full'
                    inputClassName='font-mono tracking-[0.3em] text-center placeholder:tracking-normal'
                  />
                </Field>
                <GlassButton
                  onClick={handleRemoteConnect}
                  material='tinted'
                  className='flex-shrink-0 bg-green-600 text-white'
                >
                  {t('tvConnect')}
                </GlassButton>
              </div>
            ) : (
              <div className='space-y-2'>
                <div className='flex items-center justify-between'>
                  <span className='text-xs text-gray-600 dark:text-gray-300 flex items-center gap-1.5'>
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${remoteTvOnline ? 'bg-green-500' : 'bg-yellow-500 animate-pulse'}`}
                    />
                    {remoteTvOnline ? t('tvConnected') : t('tvConnecting')}
                  </span>
                  <button
                    onClick={handleRemoteDisconnect}
                    className='text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                  >
                    {t('tvDisconnect')}
                  </button>
                </div>
                <div className='grid grid-cols-2 gap-2'>
                  <GlassButton
                    onClick={handlePushCurrent}
                    disabled={remoteState !== 'online'}
                    material='tinted'
                    className='w-full bg-green-600 text-white'
                  >
                    {t('tvPushCurrent')}
                  </GlassButton>
                  <GlassButton
                    onClick={() => remoteSend({ type: 'toggle' })}
                    disabled={remoteState !== 'online'}
                    className='w-full'
                  >
                    {t('tvPlayPause')}
                  </GlassButton>
                  <GlassButton
                    onClick={() => remoteSend({ type: 'volumeDown' })}
                    disabled={remoteState !== 'online'}
                    className='w-full'
                  >
                    {t('tvVolumeDown')}
                  </GlassButton>
                  <GlassButton
                    onClick={() => remoteSend({ type: 'volumeUp' })}
                    disabled={remoteState !== 'online'}
                    className='w-full'
                  >
                    {t('tvVolumeUp')}
                  </GlassButton>
                </div>
                <p className='text-xs text-gray-400 dark:text-gray-500'>
                  {t('tvRemoteHint')}
                </p>
              </div>
            )}
            {remoteError && (
              <p className='text-xs text-red-600 dark:text-red-400'>
                {remoteError}
              </p>
            )}
            {remotePushed && (
              <p className='text-xs text-green-600 dark:text-green-400'>
                {t('castPushed')}
              </p>
            )}
            <p className='text-xs text-gray-400 dark:text-gray-500'>
              {t('castSourceDeadHint')}
            </p>
          </div>

          {/* DLNA（高级，需本地伴生服务）——默认收起，手机遥控电视才是开箱即用的方式 */}
          <div className='rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden'>
            <button
              onClick={() => setDlnaOpen((v) => !v)}
              className='w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800'
            >
              {dlnaOpen ? (
                <ChevronDown className='w-4 h-4 flex-shrink-0' />
              ) : (
                <ChevronRight className='w-4 h-4 flex-shrink-0' />
              )}
              <MonitorPlay className='w-4 h-4 text-green-500 flex-shrink-0' />
              {t('castDlnaTitle')}
            </button>
            {dlnaOpen && (
              <div className='px-3 pb-3 space-y-2'>
                <div className='flex items-center gap-2'>
                  <Field name='dlnaServer' className='flex-1 min-w-0'>
                    <GlassInput
                      type='text'
                      value={serverBase}
                      onValueChange={setServerBase}
                      placeholder='http://192.168.1.100:8899'
                      aria-label={t('castDlnaTitle')}
                      className='w-full'
                    />
                  </Field>
                  <GlassButton
                    onClick={handleSaveServer}
                    disabled={scanning}
                    className='flex-shrink-0'
                    icon={
                      scanning ? (
                        <Loader2 className='w-4 h-4 animate-spin' />
                      ) : (
                        <Search />
                      )
                    }
                  >
                    {t('castScan')}
                  </GlassButton>
                </div>
                <p className='text-xs text-gray-500 dark:text-gray-400 leading-relaxed'>
                  {t('castDlnaHint')}
                </p>
                <p className='text-xs text-gray-500 dark:text-gray-400'>
                  {t('castServerHint')}
                </p>

                {scanning && (
                  <div className='flex items-center justify-center gap-2 py-6 text-sm text-gray-500 dark:text-gray-400'>
                    <Loader2 className='w-4 h-4 animate-spin' />
                    {t('castScanning')}
                  </div>
                )}

                {!scanning && scanned && devices.length === 0 && !error && !status && (
                  <div className='py-6 text-center text-sm text-gray-400'>
                    {t('castNoDevices')}
                  </div>
                )}

                {devices.length > 0 && (
                  <div className='space-y-2'>
                    <p className='text-xs font-medium text-gray-500 dark:text-gray-400'>
                      {t('castDevices')} ({devices.length})
                    </p>
                    {devices.map((device) => {
                      const busy = castingTo === (device.friendlyName || device.udn);
                      return (
                        <button
                          key={device.udn || device.controlUrl}
                          onClick={() => handleCast(device)}
                          disabled={busy}
                          className='w-full flex items-center gap-3 rounded-xl bg-gray-50 dark:bg-gray-800/80 px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-60'
                        >
                          {device.iconUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={device.iconUrl}
                              alt=''
                              className='w-9 h-9 rounded object-contain bg-white dark:bg-gray-700 flex-shrink-0'
                              loading='lazy'
                            />
                          ) : (
                            <div className='w-9 h-9 rounded bg-green-100 dark:bg-green-900/30 flex items-center justify-center flex-shrink-0'>
                              <MonitorPlay className='w-5 h-5 text-green-600 dark:text-green-400' />
                            </div>
                          )}
                          <div className='flex-1 min-w-0'>
                            <p className='text-sm font-medium text-gray-800 dark:text-gray-100 truncate'>
                              {device.friendlyName || t('castUnknownDevice')}
                            </p>
                            <p className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                              {device.modelName || 'DLNA'}
                            </p>
                          </div>
                          {busy && <Loader2 className='w-4 h-4 animate-spin text-green-500 flex-shrink-0' />}
                        </button>
                      );
                    })}
                    <GlassButton
                      onClick={handleScan}
                      className='w-full'
                      icon={<RefreshCw />}
                    >
                      {t('castRescan')}
                    </GlassButton>
                  </div>
                )}
                <p className='text-xs text-gray-400 dark:text-gray-500'>
                  {t('castSourceDeadHint')}
                </p>
              </div>
            )}
          </div>

          {status && !scanning && (
            <p className='text-sm text-green-600 dark:text-green-400'>{status}</p>
          )}
          {error && (
            <p className='text-sm text-red-600 dark:text-red-400 break-words'>{error}</p>
          )}
        </div>
      </GlassDialogContent>
    </GlassDialog>
  );
}
