import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  CheckCheck,
  Download,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { AppNotificationItem, AppNotificationKind } from '../types/nuvio';
import { isNativeAndroidApp, type SystemNotificationPermission } from '../utils/nativeBridge';
import { formatRelativeNotificationTime } from '../utils/notifications';
import { MediaImage } from './MediaImage';

interface NotificationsModalProps {
  notifications: AppNotificationItem[];
  unreadCount: number;
  systemPermission: SystemNotificationPermission;
  episodeNotificationsEnabled: boolean;
  onRequestSystemPermission: () => Promise<SystemNotificationPermission>;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onClearRead: () => void;
  onRemove: (id: string) => void;
  onSelectNotification: (item: AppNotificationItem) => void;
  onClose: () => void;
}

type NotificationFilter = 'all' | AppNotificationKind;

const FILTER_TABS: Array<{ id: NotificationFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'watching_new_episode', label: 'Assistindo' },
  { id: 'calendar_release', label: 'Calendário' },
  { id: 'app_update', label: 'Atualizações' },
];

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  notifications,
  unreadCount,
  systemPermission,
  episodeNotificationsEnabled,
  onRequestSystemPermission,
  onMarkAsRead,
  onMarkAllAsRead,
  onClearRead,
  onRemove,
  onSelectNotification,
  onClose,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [requestingPerm, setRequestingPerm] = useState(false);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return notifications;
    return notifications.filter((item) => item.kind === filter);
  }, [notifications, filter]);

  const hasReadItems = useMemo(
    () => notifications.some((item) => item.read),
    [notifications],
  );

  const handleEnableAlerts = async () => {
    setRequestingPerm(true);
    try {
      await onRequestSystemPermission();
    } finally {
      setRequestingPerm(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[74] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Central de notificações"
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#171717] border border-white/12 p-5 pb-[calc(1.25rem+var(--safe-bottom))] sm:p-6 animate-nuvio-sheet max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-white/18 mx-auto mb-3 sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--nuvio-accent-soft)', color: 'var(--nuvio-accent)' }}
            >
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-white truncate">Notificações</h2>
              <p className="text-[11.5px] text-[#8E8E95] tabular-nums">
                {unreadCount > 0
                  ? `${unreadCount} ${unreadCount === 1 ? 'alerta não lido' : 'alertas não lidos'}`
                  : 'Tudo em dia'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer hover:bg-white/15 transition shrink-0"
            aria-label="Fechar notificações"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(systemPermission === 'default' || systemPermission === 'denied') && (
          <div className="mb-3 rounded-2xl bg-[#202020] border border-white/10 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BellRing className="w-4 h-4 shrink-0" style={{ color: 'var(--nuvio-accent)' }} />
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-white truncate">
                  {systemPermission === 'denied'
                    ? 'Alertas do aparelho bloqueados'
                    : 'Ative os alertas no aparelho'}
                </div>
                <p className="text-[11px] text-[#A3A3A8] leading-snug">
                  {systemPermission === 'denied' && !isNativeAndroidApp()
                    ? 'Permita notificações nas configurações do navegador para este site.'
                    : 'Receba avisos de novos episódios e atualizações fora do app.'}
                </p>
              </div>
            </div>
            {(systemPermission === 'default' || isNativeAndroidApp()) && (
              <button
                type="button"
                disabled={requestingPerm}
                onClick={() => void handleEnableAlerts()}
                className="px-3 py-2 rounded-xl text-[11.5px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-60 transition"
                style={{ backgroundColor: 'var(--nuvio-accent)' }}
              >
                {requestingPerm ? 'Abrindo...' : systemPermission === 'denied' ? 'Ajustes' : 'Ativar'}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto nuvio-scrollbar-hide pb-2.5">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[12px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-white text-[#090909] font-semibold'
                    : 'bg-white/6 text-[#A3A3A8] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {(unreadCount > 0 || hasReadItems) && (
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/8 mb-2.5">
            <button
              type="button"
              disabled={unreadCount === 0}
              onClick={onMarkAllAsRead}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#D4D4D8] hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Marcar todas como lidas</span>
            </button>

            {hasReadItems && (
              <button
                type="button"
                onClick={onClearRead}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#A3A3A8] hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar lidas</span>
              </button>
            )}
          </div>
        )}

        <div className="space-y-2 overflow-y-auto nuvio-scrollbar-hide pr-0.5 flex-1">
          {filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-[#202020] border border-white/8 p-6 text-center space-y-1.5">
              <div className="text-[14px] font-semibold text-white">
                {notifications.length === 0
                  ? 'Nenhuma notificação por enquanto'
                  : 'Nenhum alerta nesta categoria'}
              </div>
              <p className="text-[12px] text-[#A3A3A8] leading-relaxed">
                {episodeNotificationsEnabled
                  ? 'Quando saírem episódios do seu calendário, da lista Assistindo ou novas versões do app, eles aparecerão aqui.'
                  : 'Os alertas de episódios estão desativados em Integrações. Ative para acompanhar lançamentos aqui.'}
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isUpdate = item.kind === 'app_update';
              const isCalendar = item.kind === 'calendar_release';
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!item.read) onMarkAsRead(item.id);
                    onSelectNotification(item);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!item.read) onMarkAsRead(item.id);
                      onSelectNotification(item);
                    }
                  }}
                  className={`rounded-2xl border p-3 flex items-center gap-3 cursor-pointer transition min-h-[72px] ${
                    item.read
                      ? 'bg-[#1D1D20] border-white/6 hover:border-white/15'
                      : 'bg-[#232327] border-white/14 hover:border-white/25'
                  }`}
                >
                  {isUpdate || !item.image ? (
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--nuvio-accent-soft)',
                        color: 'var(--nuvio-accent)',
                      }}
                    >
                      {isUpdate ? (
                        <Download className="w-5 h-5" />
                      ) : isCalendar ? (
                        <Calendar className="w-5 h-5" />
                      ) : (
                        <Play className="w-5 h-5" />
                      )}
                    </div>
                  ) : (
                    <div className="w-11 h-15 rounded-lg overflow-hidden shrink-0 bg-[#141416]">
                      <MediaImage
                        src={item.image}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        fallbackLabel={item.title}
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {!item.read && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--nuvio-accent)' }}
                          aria-label="Não lida"
                        />
                      )}
                      <div className="text-[13.5px] font-semibold text-white truncate">
                        {item.title}
                      </div>
                    </div>
                    <p className="text-[12px] text-[#B8B8BE] line-clamp-2 mt-0.5 leading-snug">
                      {item.body}
                    </p>
                    <div className="text-[11px] text-[#8E8E95] mt-1 tabular-nums">
                      {item.metaLabel || 'Alerta'} · {formatRelativeNotificationTime(item.createdAt)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(item.id);
                    }}
                    className="w-8 h-8 rounded-full text-[#8E8E95] hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer transition"
                    aria-label="Remover notificação"
                    title="Remover"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
