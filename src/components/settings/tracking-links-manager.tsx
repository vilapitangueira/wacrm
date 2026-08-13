'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Loader2, Pencil, Plus, Trash2, Link2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { SettingsPanelHead } from './settings-panel-head';

const DEFAULT_TEMPLATE =
  '(Protocolo nº: {protocol}) Não apague essa mensagem, envie para iniciarmos seu atendimento. Olá, tenho algumas dúvidas e gostaria de iniciar meu atendimento.';

interface TrackingLink {
  id: string;
  slug: string;
  destination_phone: string;
  message_template: string | null;
  label: string | null;
  active: boolean;
  created_at: string;
}

/**
 * Settings → Tracking Links. Lets an admin/agent create, edit, and
 * delete WhatsApp click-tracking links entirely from the UI — no API
 * key / curl needed (that path — `/api/v1/tracking-links` — still
 * exists for external integrations; this page talks to the
 * session-authenticated `/api/tracking-links` instead). See
 * docs/TRACKING.md for how the protocol/attribution mechanism works.
 */
export function TrackingLinksManager() {
  const t = useTranslations('Settings.trackingLinks');
  const { user, accountId, loading: authLoading, canSendMessages, canEditSettings } = useAuth();

  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState<TrackingLink[]>([]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TrackingLink | null>(null);
  const [saving, setSaving] = useState(false);
  const [phone, setPhone] = useState('');
  const [label, setLabel] = useState('');
  const [messageTemplate, setMessageTemplate] = useState(DEFAULT_TEMPLATE);

  const [deleteTarget, setDeleteTarget] = useState<TrackingLink | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchLinks() {
    setLoading(true);
    try {
      const res = await fetch('/api/tracking-links');
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('toastLoadFailed'));
        return;
      }
      setLinks(data.links ?? []);
    } catch (err) {
      console.error('fetchLinks error:', err);
      toast.error(t('toastLoadFailed'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user || !accountId) return;
    fetchLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, accountId]);

  function openCreate() {
    setEditing(null);
    setPhone('');
    setLabel('');
    setMessageTemplate(DEFAULT_TEMPLATE);
    setDialogOpen(true);
  }

  function openEdit(link: TrackingLink) {
    setEditing(link);
    setPhone(link.destination_phone);
    setLabel(link.label ?? '');
    setMessageTemplate(link.message_template ?? DEFAULT_TEMPLATE);
    setDialogOpen(true);
  }

  async function handleSave() {
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      toast.error(t('toastPhoneRequired'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        destination_phone: trimmedPhone,
        label: label.trim() || null,
        message_template: messageTemplate.trim() || null,
      };

      const res = await fetch(
        editing ? `/api/tracking-links/${editing.id}` : '/api/tracking-links',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('toastSaveFailed'));
        return;
      }

      toast.success(editing ? t('toastUpdated') : t('toastCreated'));
      setDialogOpen(false);
      await fetchLinks();
    } catch (err) {
      console.error('handleSave error:', err);
      toast.error(t('toastSaveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tracking-links/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t('toastDeleteFailed'));
        return;
      }
      toast.success(t('toastDeleted'));
      setDeleteTarget(null);
      await fetchLinks();
    } catch (err) {
      console.error('handleDelete error:', err);
      toast.error(t('toastDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  }

  function linkUrl(link: TrackingLink): string {
    return typeof window !== 'undefined' ? `${window.location.origin}/l/${link.slug}` : `/l/${link.slug}`;
  }

  function handleCopy(link: TrackingLink) {
    navigator.clipboard.writeText(linkUrl(link));
    toast.success(t('toastCopySuccess'));
  }

  if (loading) {
    return (
      <section className="animate-in fade-in-50 duration-200">
        <SettingsPanelHead title={t('title')} description={t('description')} />
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      </section>
    );
  }

  return (
    <section className="animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title={t('title')}
        description={t('description')}
        action={
          canSendMessages ? (
            <Button
              onClick={openCreate}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Plus className="size-4" />
              {t('createLink')}
            </Button>
          ) : undefined
        }
      />

      {links.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Link2 className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {links.map((link) => (
            <Card key={link.id} className={!link.active ? 'opacity-60' : undefined}>
              <CardContent className="flex items-start justify-between gap-4 py-4">
                <div className="min-w-0 space-y-1">
                  {link.label && (
                    <p className="text-xs font-medium text-primary">{link.label}</p>
                  )}
                  <p className="text-sm text-foreground break-words">
                    {link.message_template || DEFAULT_TEMPLATE}
                  </p>
                  <p className="text-sm text-muted-foreground">{link.destination_phone}</p>
                  <a
                    href={linkUrl(link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:text-primary/80 transition-colors break-all"
                  >
                    {linkUrl(link)}
                  </a>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleCopy(link)}
                    className="border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                    title={t('copyLink')}
                  >
                    <Copy className="size-4" />
                  </Button>
                  {canSendMessages && (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => openEdit(link)}
                      className="border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                      title={t('edit')}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  )}
                  {canEditSettings && (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setDeleteTarget(link)}
                      className="border-red-900 text-red-400 hover:text-red-300 hover:bg-red-950/40"
                      title={t('delete')}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t('editLink') : t('createDialogTitle')}</DialogTitle>
            <DialogDescription>{t('dialogDesc')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('labelOptional')}</Label>
              <Input
                placeholder={t('labelPlaceholder')}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('destinationPhone')}</Label>
              <Input
                placeholder={t('destinationPhonePlaceholder')}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
              <p className="text-xs text-muted-foreground">{t('destinationPhoneHint')}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('message')}</Label>
              <Textarea
                rows={4}
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
              <p className="text-xs text-muted-foreground">
                {t('messageHint', { placeholder: '{protocol}' })}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              className="border-border text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : editing ? (
                t('saveChanges')
              ) : (
                t('createLink')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteTitle')}</DialogTitle>
            <DialogDescription>{t('deleteDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="border-border text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              {t('cancel')}
            </Button>
            <Button
              onClick={handleDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleting ? <Loader2 className="size-4 animate-spin" /> : t('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
