import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, Brain, Camera, ImagePlus, Layers, Pencil, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AI_MAX_PHOTOS, type GeneratedCard } from '@shared/ai';
import type { SetDetail } from '@shared/api';
import { LIMITS } from '@shared/constants';
import { plainToRich } from '@shared/richtext';
import { Button } from '@/components/ui/button';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { generateFromPhotos, useAiAvailable, useRecordUsage } from '@/lib/ai';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { shrinkImage } from '@/lib/images';
import { useErrorMessage, useUser } from '@/lib/me';
import { usePageTitle } from '@/lib/page';
import { keys } from '@/lib/query';
import { invalidateSetLists } from '@/lib/sets';

const COUNTS = [10, 15, 20, 30];

interface Photo {
  file: File;
  url: string;
}

type Stage = 'pick' | 'shrinking' | 'reading' | 'review';

/**
 * Photo to deck: photos of notes in, a study set out. The cards are shown for
 * a quick check (AI can misread handwriting), then one tap saves the set and
 * opens it in a study mode.
 */
export default function PhotoDeck() {
  const { t, locale } = useI18n();
  usePageTitle(t('photo.title'));
  const navigate = useNavigate();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const recordUsage = useRecordUsage();
  const available = useAiAvailable();
  const user = useUser();

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [count, setCount] = useState(15);
  const [stage, setStage] = useState<Stage>('pick');
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [cards, setCards] = useState<GeneratedCard[]>([]);
  const [saving, setSaving] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  // Free the preview images when they are no longer shown.
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), [photos]);
  useEffect(() => {
    if (stage === 'review') reviewHeading.current?.focus();
  }, [stage]);

  const language = useMemo(() => (locale === 'en' || locale === 'es' || locale === 'ar' ? locale : 'en'), [locale]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const added = [...list].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    setPhotos((current) => [...current, ...added.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, AI_MAX_PHOTOS));
    setError(null);
  };

  const removePhoto = (index: number) => setPhotos((current) => current.filter((_, i) => i !== index));

  const make = async () => {
    setError(null);
    setStage('shrinking');
    try {
      const prepared = await Promise.all(photos.map((p) => shrinkImage(p.file)));
      setStage('reading');
      const result = await generateFromPhotos(prepared, { count, termLang: language, definitionLang: language });
      recordUsage(result.usage);
      setTitle((result.title ?? '').slice(0, LIMITS.titleMax));
      setCards(result.cards);
      setStage('review');
    } catch (err) {
      setError(errorMessage(err));
      setStage('pick');
    }
  };

  const save = async (then: 'learn' | 'flashcards' | 'edit') => {
    const kept = cards.filter((c) => c.term.trim() && c.definition.trim());
    if (kept.length === 0) return;
    setSaving(true);
    try {
      const set = await api<SetDetail>('/api/sets', {
        method: 'POST',
        body: {
          title: title.trim() || t('photo.defaultTitle'),
          description: '',
          subject: 'other',
          termLang: language,
          definitionLang: language,
          visibility: 'private',
          cards: kept.map((c) => ({ term: plainToRich(c.term.trim()), definition: plainToRich(c.definition.trim()), aiGenerated: true })),
        },
      });
      client.setQueryData(keys.set(set.id), set);
      void invalidateSetLists(client);
      navigate(then === 'edit' ? `/sets/${set.id}/edit` : `/sets/${set.id}/${then}`);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const startOver = () => {
    setPhotos([]);
    setCards([]);
    setTitle('');
    setError(null);
    setStage('pick');
  };

  if (!available) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="text-3xl font-extrabold">{t('photo.title')}</h1>
        <Alert className="mt-5">{t('photo.unavailable')}</Alert>
      </div>
    );
  }

  if (stage === 'shrinking' || stage === 'reading') {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 py-20 text-center">
        <Spinner className="size-9 text-primary" label={t(stage === 'shrinking' ? 'photo.shrinking' : 'photo.reading')} />
        <p className="text-lg font-semibold" aria-hidden="true">
          {t(stage === 'shrinking' ? 'photo.shrinking' : 'photo.reading')}
        </p>
        <p className="text-muted-foreground">{t('photo.readingHint')}</p>
      </div>
    );
  }

  if (stage === 'review') {
    const usable = cards.filter((c) => c.term.trim() && c.definition.trim()).length;
    return (
      <div className="mx-auto max-w-2xl">
        <h1 ref={reviewHeading} tabIndex={-1} className="text-3xl font-extrabold outline-none">
          {t('photo.reviewTitle')}
        </h1>
        <p className="mt-2 text-muted-foreground">{t('photo.reviewHint')}</p>
        {error ? (
          <Alert variant="error" className="mt-4">
            {error}
          </Alert>
        ) : null}
        {cards.length === 0 ? (
          <Alert variant="warning" className="mt-5">
            {t('photo.nothingFound')}
          </Alert>
        ) : (
          <>
            <Field label={t('photo.deckTitle')} className="mt-5">
              {(p) => <Input {...p} value={title} maxLength={LIMITS.titleMax} placeholder={t('photo.defaultTitle')} dir="auto" onChange={(e) => setTitle(e.target.value)} />}
            </Field>
            <ol className="mt-4 flex flex-col gap-3">
              {cards.map((card, index) => (
                <li key={index} className="flex gap-2 rounded-2xl border border-border bg-card p-3 shadow-card">
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <Input
                      aria-label={t('ai.termField', { number: index + 1 })}
                      value={card.term}
                      dir="auto"
                      maxLength={LIMITS.cardSideMax}
                      onChange={(e) => setCards((all) => all.map((c, i) => (i === index ? { ...c, term: e.target.value } : c)))}
                    />
                    <Textarea
                      aria-label={t('ai.definitionField', { number: index + 1 })}
                      value={card.definition}
                      rows={2}
                      dir="auto"
                      maxLength={LIMITS.cardSideMax}
                      onChange={(e) => setCards((all) => all.map((c, i) => (i === index ? { ...c, definition: e.target.value } : c)))}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('photo.removeCard', { number: index + 1 })}
                    onClick={() => setCards((all) => all.filter((_, i) => i !== index))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ol>
          </>
        )}
        <div className="sticky bottom-0 -mx-4 mt-5 flex flex-col gap-2 bg-background/95 px-4 py-3 backdrop-blur-md sm:static sm:mx-0 sm:flex-row sm:flex-wrap sm:bg-transparent sm:p-0">
          {usable > 0 ? (
            <>
              <Button size="lg" loading={saving} onClick={() => void save('learn')}>
                <Brain aria-hidden="true" />
                {t('photo.studyLearn')}
              </Button>
              <Button size="lg" variant="secondary" disabled={saving} onClick={() => void save('flashcards')}>
                <Layers aria-hidden="true" />
                {t('photo.studyFlashcards')}
              </Button>
              <Button size="lg" variant="ghost" disabled={saving} onClick={() => void save('edit')}>
                <Pencil aria-hidden="true" />
                {t('photo.openEditor')}
              </Button>
            </>
          ) : null}
          <Button size="lg" variant="ghost" disabled={saving} onClick={startOver}>
            <RotateCcw aria-hidden="true" />
            {t('photo.startOver')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="flex items-center gap-3 text-3xl font-extrabold">
        <Camera className="size-8 text-primary" aria-hidden="true" />
        {t('photo.title')}
      </h1>
      <p className="mt-2 text-lg text-muted-foreground">{t('photo.intro')}</p>

      {!user?.emailVerified ? (
        <Alert variant="warning" className="mt-4">
          {t('ai.needsVerify')}
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="error" className="mt-4">
          {error}
        </Alert>
      ) : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button size="lg" className="h-16" disabled={photos.length >= AI_MAX_PHOTOS} onClick={() => cameraInput.current?.click()}>
          <Camera aria-hidden="true" />
          {t('photo.take')}
        </Button>
        <Button size="lg" variant="secondary" className="h-16" disabled={photos.length >= AI_MAX_PHOTOS} onClick={() => filesInput.current?.click()}>
          <ImagePlus aria-hidden="true" />
          {t('photo.choose')}
        </Button>
      </div>
      {/* The camera opens directly on phones; elsewhere this is a normal file picker. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={filesInput}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label={t('photo.choose')}
        data-testid="photo-files"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <p className="mt-2 text-sm text-muted-foreground">{t('photo.limit', { count: AI_MAX_PHOTOS })}</p>

      {photos.length ? (
        <section aria-labelledby="photos-heading" className="mt-6">
          <h2 id="photos-heading" className="font-bold">
            {t('photo.photosLabel')}
          </h2>
          <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photos.map((photo, index) => (
              <li key={photo.url} className="relative">
                <img src={photo.url} alt={t('photo.photoAlt', { number: index + 1 })} className="aspect-[3/4] w-full rounded-xl border border-border object-cover" />
                <Button
                  variant="secondary"
                  size="icon-sm"
                  className="absolute end-1 top-1 rounded-full shadow-card"
                  aria-label={t('photo.removePhoto', { number: index + 1 })}
                  onClick={() => removePhoto(index)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-end gap-3">
            <Field label={t('photo.countLabel')} className="w-40">
              {(p) => (
                <Select {...p} value={String(count)} onChange={(e) => setCount(Number(e.target.value))}>
                  {COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button size="lg" className="flex-1 sm:flex-none" disabled={!user?.emailVerified} onClick={() => void make()}>
              <Sparkles aria-hidden="true" />
              {t('photo.make')}
            </Button>
          </div>
        </section>
      ) : (
        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-dashed border-input p-5 text-muted-foreground">
          <BookOpen className="size-6 shrink-0" aria-hidden="true" />
          <p>{t('photo.promoBody')}</p>
        </div>
      )}
    </div>
  );
}
