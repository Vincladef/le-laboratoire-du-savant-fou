import {
  navigation,
  filterReview,
  revealIndividually,
  gradeReview,
  activateReviewQuestion,
} from './navigation';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { readdir, readFile } from 'node:fs/promises';
const password = 'Learning-Browser-Password-42!';
async function register(page: Page) {
  const email = `study-${crypto.randomUUID()}@example.test`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Créer mon espace' }).click();
  await page.getByLabel('Votre nom').fill('Camille Mémoire');
  await page.getByLabel('Adresse email').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Créer mon compte', exact: true }).click();
  let mail: any;
  await expect
    .poll(async () => {
      const files = await readdir(`${process.env.LAB_E2E_DIR}/mail`).catch(() => []);
      const entries = await Promise.all(
        files.map(async (f) => {
          try {
            return JSON.parse(await readFile(`${process.env.LAB_E2E_DIR}/mail/${f}`, 'utf8'));
          } catch {
            return null;
          } // A local mailbox file may still be being written.
        }),
      );
      mail = entries.find((m) => m.to === email);
      return Boolean(mail);
    })
    .toBe(true);
  await page.goto(mail.url);
  await expect(page).toHaveURL(/\/library$/);
  return email;
}
async function selectText(page: Page, text: string) {
  await page.getByRole('textbox', { name: 'Contenu du document' }).focus();
  await page.evaluate((text) => {
    const root = document.querySelector('[aria-label="Contenu du document"]')!;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
      nodes: Text[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) nodes.push(node as Text);
    const all = nodes.map((n) => n.textContent).join(''),
      start = all.indexOf(text);
    if (start < 0) throw new Error('Texte introuvable');
    let offset = 0,
      from: Text | undefined,
      to: Text | undefined,
      fromOffset = 0,
      toOffset = 0;
    for (const n of nodes) {
      const end = offset + n.length;
      if (!from && start < end) {
        from = n;
        fromOffset = start - offset;
      }
      if (start + text.length <= end) {
        to = n;
        toOffset = start + text.length - offset;
        break;
      }
      offset = end;
    }
    const range = document.createRange();
    range.setStart(from!, fromOffset);
    range.setEnd(to!, toOffset);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  }, text);
  await expect(
    page.getByRole('button', { name: 'Créer un texte à trous', exact: true }),
  ).toBeVisible();
}
const saved = async (page: Page) =>
  expect(page.locator('.save-state')).toHaveText('Enregistré', { timeout: 20000 });
test('révision unique : contexte, filtres combinés, indice local, difficulté facultative, réseau et reconnexion', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  const errors: string[] = [],
    obsoleteRequests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.url().includes('/api/learning/')) obsoleteRequests.push(r.url());
  });
  const email = await register(page);
  await page.getByRole('button', { name: 'Nouveau document', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Contenu du document' });
  await editor.fill(
    'La cellule contient un noyau.\nLes mitochondries produisent de l’énergie.\nLe ribosome fabrique les protéines.',
  );
  await selectText(page, 'cellule');
  await page.getByRole('button', { name: 'Gras (Ctrl+B)', exact: true }).click();
  await selectText(page, 'La cellule contient un noyau.');
  await page.getByRole('button', { name: 'Créer un texte à trous', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(editor.locator('.memory-inline-hint')).toHaveCount(1);
  await editor.getByRole('button', { name: 'Ajouter un indice à ce trou' }).click();
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByLabel('Indice facultatif')
    .fill('Unité du vivant');
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByRole('combobox', { name: 'Priorité', exact: true })
    .selectOption('high');
  await expect(
    page
      .getByRole('region', { name: 'Réglages du passage' })
      .getByRole('combobox', { name: 'Difficulté', exact: true }),
  ).toHaveValue('unrated');
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByRole('combobox', { name: 'Difficulté', exact: true })
    .selectOption('hard');
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByRole('button', { name: 'Enregistrer', exact: true })
    .click();
  await expect(editor.locator('strong')).toHaveText('cellule');
  for (const [text, priority] of [
    ['Les mitochondries produisent de l’énergie.', 'medium'],
    ['Le ribosome fabrique les protéines.', 'low'],
  ]) {
    await selectText(page, text);
    await editor.press('ControlOrMeta+Shift+m');
    await expect(editor).toBeFocused();
    await editor.locator('[data-memory-id]').filter({ hasText: text }).first().click();
    await expect(
      page
        .getByRole('region', { name: 'Réglages du passage' })
        .getByRole('combobox', { name: 'Priorité', exact: true }),
    ).toHaveValue('medium');
    await expect(
      page
        .getByRole('region', { name: 'Réglages du passage' })
        .getByRole('combobox', { name: 'Difficulté', exact: true }),
    ).toHaveValue('unrated');
    await page
      .getByRole('region', { name: 'Réglages du passage' })
      .getByRole('combobox', { name: 'Priorité', exact: true })
      .selectOption(priority);
    await page
      .getByRole('region', { name: 'Réglages du passage' })
      .getByRole('button', { name: 'Enregistrer', exact: true })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await saved(page);
  const id = page.url().split('/').pop()!;
  const original = await (await page.request.get(`/api/documents/${id}`)).json();
  await page.getByRole('button', { name: 'Réviser ce document', exact: true }).click();
  await expect(page).toHaveURL(`/study/${id}`);
  await expect(page.locator('.review-reveal')).toHaveCount(3);
  await expect(page.getByLabel('Filtrer par priorité')).toContainText('Toutes');
  await expect(page.getByLabel('Filtrer par difficulté')).toContainText('Toutes');
  await expect(page.locator('.review-filter input:checked')).toHaveCount(7);
  await expect(page.getByRole('button', { name: 'Tout révéler', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Masquer', exact: true })).toHaveCount(0);
  const paper = page.getByRole('document', { name: 'Document de révision' });
  const bounds = await paper.boundingBox();
  expect(bounds!.y).toBeLessThan(330);
  await filterReview(page, 'priority', 'high');
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  await expect(paper).toContainText('Les mitochondries produisent');
  await expect(paper).toContainText('Le ribosome fabrique');
  await page.getByLabel('Afficher l’indice du passage 1', { exact: true }).click();
  await expect(page.locator('.review-hint[open] [role=note]')).toContainText('Unité du vivant');
  await expect(page.getByLabel('Indice du passage 1', { exact: true })).not.toBeVisible();
  await page.getByRole('button', { name: 'Modifier l’indice du passage 1' }).click();
  await expect(page.getByLabel('Indice du passage 1', { exact: true })).toHaveValue(
    'Unité du vivant',
  );
  await expect(page.locator('.review-hint')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Révéler le passage 1', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Évaluation du passage 1' })).toBeVisible();
  const inspector = page.getByRole('complementary', { name: 'Évaluation du passage 1' });
  await expect(inspector.getByText(/Question \d+ sur \d+/)).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Question précédente' })).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Question suivante' })).toHaveCount(0);
  // The document is a reading surface, with no per-hole dropdowns.
  await expect(page.locator('.review-inline-select')).toHaveCount(0);
  await expect(page.locator('.review-inspector-grade button')).toHaveCount(3);
  await expect(inspector.locator('.review-inspector-priorities button')).toHaveCount(3);
  await expect(inspector.getByRole('combobox')).toHaveCount(0);
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await expect(paper.locator('strong')).toHaveText('cellule');
  // Revealing is entirely optional and never writes an evaluation.
  let passages = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(passages.map((p: any) => p.difficulty)).toEqual(['hard', 'unrated', 'unrated']);
  expect(passages.map((p: any) => p.difficultyRevision)).toEqual([1, 0, 0]);
  await gradeReview(page, 1, 'hard');
  // Choosing the current value is a no-op, not an extra evaluation or save.
  await expect(
    page.getByRole('button', { name: 'Évaluer difficile le passage 1' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await filterReview(page, 'priority', 'all');
  await revealIndividually(page);
  for (const [number, difficulty] of [
    [2, 'medium'],
    [3, 'easy'],
  ] as const) {
    await gradeReview(page, number, difficulty);
    await expect(page.getByRole('status')).toHaveText('Difficulté enregistrée.');
  }
  for (const difficulty of ['easy', 'medium', 'hard']) {
    await filterReview(page, 'difficulty', difficulty);
    await expect(page.locator('.review-reveal')).toHaveCount(1);
  }
  await filterReview(page, 'difficulty', ['easy', 'hard']);
  await expect(page.locator('.review-reveal')).toHaveCount(2);
  await filterReview(page, 'priority', ['high', 'low']);
  await expect(page.locator('.review-reveal')).toHaveCount(2);
  await filterReview(page, 'priority', ['high', 'medium']);
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  await expect(paper).toContainText('Le ribosome fabrique les protéines.');
  await filterReview(page, 'difficulty', []);
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await filterReview(page, 'priority', 'all');
  await filterReview(page, 'difficulty', 'unrated');
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await expect(paper).toContainText('La cellule contient un noyau.');
  await filterReview(page, 'difficulty', 'hard');
  await filterReview(page, 'priority', 'medium');
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await filterReview(page, 'priority', 'high');
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  await page.getByRole('heading', { name: 'Réviser', exact: true }).click();
  await page.keyboard.press('Space');
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await page.route(
    '**/api/anchors/*/difficulty',
    async (route) => {
      await route.fetch();
      await route.abort('failed');
    },
    { times: 1 },
  );
  await gradeReview(page, 1, 'easy');
  await expect(page.getByRole('button', { name: 'Réessayer l’enregistrement' })).toBeVisible();
  await filterReview(page, 'priority', 'all');
  await expect(page.getByRole('button', { name: 'Réessayer l’enregistrement' })).toBeVisible();
  await page.getByRole('button', { name: 'Réessayer l’enregistrement' }).click();
  await expect(page.getByRole('status')).toHaveText('Difficulté enregistrée.');
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  const stored = await (await page.request.get(`/api/documents/${id}`)).json();
  expect(stored.content).toEqual(original.content);
  expect(stored.revision).toBe(original.revision);
  passages = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(passages[0]).toMatchObject({
    difficulty: 'easy',
    difficultyRevision: 2,
    priority: 'high',
  });
  await filterReview(page, 'priority', 'all');
  await filterReview(page, 'difficulty', 'all');
  await revealIndividually(page);
  await activateReviewQuestion(page, 3);
  await expect(page.getByRole('button', { name: 'Priorité basse du passage 3' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Priorité haute du passage 3' }).click();
  await expect(page.getByRole('status')).toHaveText('Priorité enregistrée.');
  await expect(page.getByRole('button', { name: 'Priorité haute du passage 3' })).toHaveAttribute('aria-pressed', 'true');
  const afterPriority = await (await page.request.get(`/api/documents/${id}`)).json();
  expect(afterPriority.revision).toBe(original.revision + 1);
  expect(
    afterPriority.content.content[0].content
      .flatMap((node: any) => node.marks || [])
      .filter((mark: any) => mark.type === 'memoryAnchor')
      .at(-1)?.attrs?.priority,
  ).toBe('high');
  passages = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(passages[2].priority).toBe('high');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('.review-reveal')).toHaveCount(3);
  await revealIndividually(page);
  await page.context().setOffline(true);
  await gradeReview(page, 2, 'hard');
  await expect(page.getByRole('button', { name: 'Réessayer l’enregistrement' })).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Réessayer l’enregistrement' }).click();
  await expect(page.getByRole('status')).toHaveText('Difficulté enregistrée.');
  await page.getByLabel('Afficher l’indice du passage 1', { exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), {
      timeout: 5000,
    })
    .toBe(true);
  await page.screenshot({ path: info.outputPath('revision-simple-mobile.png'), fullPage: true });
  await navigation(page);
  await page.getByRole('button', { name: 'Déconnexion', exact: true }).click();
  await page.getByLabel('Adresse email').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Me connecter', exact: true }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.goto(`/study/free/${id}`);
  await expect(page).toHaveURL(`/study/${id}`);
  await expect(page.locator('.review-reveal')).toHaveCount(3);
  passages = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(passages.map((p: any) => p.difficulty)).toEqual(['easy', 'hard', 'easy']);
  await page.goto(`/document/${id}`);
  await expect(editor).toBeVisible();
  await page.getByRole('button', { name: /^Passages/ }).click();
  await page.getByLabel('Difficulté du passage 1', { exact: true }).selectOption('hard');
  await expect
    .poll(async () => {
      const rows = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
      return rows[0].difficulty;
    })
    .toBe('hard');
  await page.getByLabel('Priorité du passage 1', { exact: true }).selectOption('medium');
  await page.getByRole('button', { name: 'Modifier l’indice', exact: true }).first().click();
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByLabel('Indice facultatif')
    .fill('Indice amélioré');
  await page
    .getByRole('region', { name: 'Réglages du passage' })
    .getByRole('button', { name: 'Enregistrer', exact: true })
    .click();
  await saved(page);
  passages = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(passages[0]).toMatchObject({
    difficulty: 'hard',
    priority: 'medium',
    hint: 'Indice amélioré',
  });
  await expect(editor.locator('strong')).toHaveText('cellule');
  await page.getByRole('button', { name: 'Réviser ce document', exact: true }).click();
  await filterReview(page, 'priority', 'medium');
  await filterReview(page, 'difficulty', 'hard');
  await expect(page.locator('.review-reveal')).toHaveCount(2);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: info.outputPath('revision-simple-desktop.png'), fullPage: true });

  // Editing an index is possible directly from review, even while its answer is hidden.
  await filterReview(page, 'priority', 'all');
  await filterReview(page, 'difficulty', 'all');
  await page.getByLabel('Ajouter un indice au passage 2', { exact: true }).click();
  await page
    .getByLabel('Indice du passage 2', { exact: true })
    .fill('Une piste pendant la révision');
  await page.locator('.review-hint[open]').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Indice enregistré.');
  await expect(page.getByLabel('Afficher l’indice du passage 2', { exact: true })).toBeVisible();
  let afterHint = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(afterHint[1]).toMatchObject({ hint: 'Une piste pendant la révision', difficulty: 'hard' });
  await page.getByLabel('Afficher l’indice du passage 2', { exact: true }).click();
  await expect(page.locator('.review-hint[open] [role=note]')).toContainText(
    'Une piste pendant la révision',
  );
  await page.getByRole('button', { name: 'Modifier l’indice du passage 2' }).click();
  await page.getByLabel('Indice du passage 2', { exact: true }).fill('Indice corrigé');
  await page.locator('.review-hint[open]').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Indice enregistré.');
  afterHint = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(afterHint[1].hint).toBe('Indice corrigé');
  await page.getByLabel('Afficher l’indice du passage 2', { exact: true }).click();
  await page.getByRole('button', { name: 'Modifier l’indice du passage 2' }).click();
  await page.locator('.review-hint[open]').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('status')).toHaveText('Indice supprimé.');
  afterHint = await (await page.request.get(`/api/documents/${id}/anchors`)).json();
  expect(afterHint[1]).toMatchObject({ hint: '', difficulty: 'hard' });
  await expect(page.getByLabel('Ajouter un indice au passage 2', { exact: true })).toBeVisible();
  expect(obsoleteRequests).toEqual([]);
  expect(errors).toEqual([]);
});
test('les écrans Neon proposent la confirmation par code et la récupération par lien', async ({
  page,
}) => {
  await page.route('**/api/config', (r) =>
    r.fulfill({ json: { local: false, google: true, email: true, managed: true } }),
  );
  await page.route('**/api/auth/sign-up/email', (r) =>
    r.fulfill({ json: { user: { id: crypto.randomUUID() }, token: null } }),
  );
  await page.route('**/api/auth/request-password-reset', (r) =>
    r.fulfill({ json: { status: true } }),
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Continuer avec Google' })).toBeVisible();
  await page.getByRole('button', { name: 'Créer mon espace' }).click();
  await page.getByLabel('Votre nom').fill('Test interface');
  await page.getByLabel('Adresse email').fill('interface@example.test');
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Créer mon compte', exact: true }).click();
  await expect(page.getByLabel('Code reçu par email')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmer mon adresse' })).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à la connexion' }).click();
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByRole('button', { name: 'Envoyer le lien de récupération' }).click();
  await expect(page.getByRole('status')).toContainText('un email de récupération');
});

test('trous liés : une seule question, révélation simultanée, réglages communs et dissociation', async ({
  page,
}) => {
  test.setTimeout(100000);
  await register(page);
  const first = crypto.randomUUID(),
    second = crypto.randomUUID();
  const mark = (id: string) => ({
    type: 'text',
    text: '1789',
    marks: [
      {
        type: 'memoryAnchor',
        attrs: {
          id,
          sourceId: null,
          hint: 'Révolution française',
          priority: 'medium',
        },
      },
    ],
  });
  const response = await page.request.post('/api/documents', {
    headers: { Origin: 'http://localhost:5174' },
    data: {
      title: 'Les deux révolutions',
      layout: { format: 'A4', margin: 20, landscape: false },
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'La Révolution française débute en ' },
              mark(first),
              { type: 'text', text: '. Elle débute en ' },
              mark(second),
              { type: 'text', text: ' pour les élèves.' },
            ],
          },
        ],
      },
    },
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  await page.goto('/document/' + id);
  const editor = page.getByRole('textbox', { name: 'Contenu du document' });
  await expect(editor.locator('[data-memory-id]')).toHaveCount(2);
  await editor.locator('[data-memory-id]').first().click();
  const panel = page.getByRole('region', { name: 'Réglages du passage' });
  await panel.getByLabel('Associer le trou à un autre passage').selectOption(second);
  await saved(page);
  let rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows).toHaveLength(2);
  expect(rows.map((p: any) => p.groupId)).toEqual([first, first]);

  await page.goto('/study/' + id);
  await expect(page.locator('.review-context')).toContainText('0 / 1 réponses révélées');
  await expect(page.locator('.review-reveal')).toHaveCount(2);
  await page.locator('.review-reveal').last().click();
  await expect(page.locator('.review-reveal')).toHaveCount(0);
  await expect(page.locator('.review-context')).toContainText('1 / 1 réponses révélées');
  // Two occurrences share a single contextual grader.
  await expect(page.locator('.review-inspector')).toHaveCount(1);
  await expect(page.locator('.review-inline-select')).toHaveCount(0);
  await gradeReview(page, 1, 'hard');
  await expect(page.getByRole('status')).toHaveText('Difficulté enregistrée.');
  await expect(
    page.getByRole('button', { name: 'Évaluer difficile le passage 1' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Priorité haute du passage 1' }).click();
  await expect(page.getByRole('status')).toHaveText('Priorité enregistrée.');
  rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows.map((p: any) => [p.priority, p.difficulty])).toEqual([
    ['high', 'hard'],
    ['high', 'hard'],
  ]);
  await page.getByLabel('Afficher l’indice du passage 1', { exact: true }).last().click();
  await expect(page.locator('.review-hint[open] [role=note]')).toContainText(
    'Révolution française',
  );
  await page.getByRole('button', { name: 'Modifier l’indice du passage 1' }).click();
  await page.locator('.review-hint[open] textarea').fill('14 juillet');
  await page.locator('.review-hint[open]').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Indice enregistré.');
  rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows.map((p: any) => p.hint)).toEqual(['14 juillet', '14 juillet']);

  await page.goto('/document/' + id);
  await editor.locator('[data-memory-id]').last().click();
  await page.getByRole('button', { name: 'Dissocier ce trou' }).click();
  await saved(page);
  rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows[0].groupId).toBe(first);
  expect(rows[1].groupId).toBeUndefined();
  expect(rows.map((p: any) => p.difficulty)).toEqual(['hard', 'hard']);
  await page.goto('/study/' + id);
  await expect(page.locator('.review-context')).toContainText('0 / 2 réponses révélées');
  await page.goto('/document/' + id);
  await editor.locator('[data-memory-id]').first().click();
  await expect(
    page.getByRole('button', { name: 'Associer les occurrences identiques' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Associer les occurrences identiques' }).click();
  await saved(page);
  await page.goto('/study/' + id);
  await expect(page.locator('.review-context')).toContainText('0 / 1 réponses révélées');
});

test('clic Lier au trou de référence crée une deuxième annotation sur la sélection', async ({
  page,
}) => {
  test.setTimeout(70000);
  await register(page);
  await page.getByRole('button', { name: 'Nouveau document', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Contenu du document' });
  await editor.fill('La révolution française en 1789. Ensuite, autre date 1790.');
  await selectText(page, '1789');
  await page.getByRole('button', { name: 'Créer un texte à trous', exact: true }).click();
  await expect(editor.locator('[data-memory-id]')).toHaveCount(1);
  await selectText(page, '1790');
  await page.getByRole('button', { name: 'Lier au trou de référence', exact: true }).click();
  await expect(editor.locator('[data-memory-id]')).toHaveCount(2);
  const id = page.url().split('/').pop();
  await saved(page);
  const rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows.map((p: any) => p.groupId)).toEqual([rows[0].id, rows[0].id]);
});

test('lier directement un deuxième trou préexistant au précédent depuis le texte sélectionné', async ({
  page,
}) => {
  test.setTimeout(70000);
  await register(page);
  const first = crypto.randomUUID(),
    second = crypto.randomUUID();
  const mark = (id: string, text: string) => ({
    type: 'text',
    text,
    marks: [
      {
        type: 'memoryAnchor',
        attrs: {
          id,
          sourceId: null,
          hint: 'La date',
          priority: 'medium',
        },
      },
    ],
  });
  const response = await page.request.post('/api/documents', {
    headers: { Origin: 'http://localhost:5174' },
    data: {
      title: 'Chronologie française',
      layout: { format: 'A4', margin: 20, landscape: false },
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'En ' },
              mark(first, '1789'),
              { type: 'text', text: ' puis en ' },
              mark(second, '1790'),
              { type: 'text', text: ' événements.' },
            ],
          },
        ],
      },
    },
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  await page.goto('/document/' + id);
  const editor = page.getByRole('textbox', { name: 'Contenu du document' });
  await expect(editor.locator('[data-memory-id]')).toHaveCount(2);
  // Linking is explicit, never based on an invisible document-position fallback.
  await page.getByLabel('Trou de référence', { exact: true }).selectOption(first);
  await selectText(page, '1790');
  await page.getByRole('button', { name: 'Lier au trou de référence', exact: true }).click();
  await expect(editor.locator('[data-memory-id]')).toHaveCount(2);
  await saved(page);
  const rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows.map((p: any) => p.groupId)).toEqual([first, first]);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.goto('/study/' + id);
  await expect(page.locator('.review-context')).toContainText('0 / 1 réponses révélées');
});

test.describe('liaison tactile', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('le bouton Lier conserve le passage sélectionné sur mobile', async ({ page }) => {
    test.setTimeout(70000);
    await register(page);
    await page.getByRole('button', { name: 'Nouveau document', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Contenu du document' });
    await editor.fill('La première date 1789 et la seconde 1790.');
    await selectText(page, '1789');
    await page.getByRole('button', { name: 'Créer un texte à trous', exact: true }).tap();
    await expect(editor.locator('[data-memory-id]')).toHaveCount(1);
    await selectText(page, '1790');
    await page.getByRole('button', { name: 'Lier la sélection au trou de référence' }).tap();
    await expect(editor.locator('[data-memory-id]')).toHaveCount(2);
    await saved(page);
    const id = page.url().split('/').pop();
    const rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
    expect(rows.map((p: any) => p.groupId)).toEqual([rows[0].id, rows[0].id]);
  });
});

test('refonte de révision : lecture fluide, groupes visibles, évaluation unique et responsive', async ({
  page,
}, info) => {
  test.setTimeout(100000);
  await register(page);
  const first = crypto.randomUUID(),
    second = crypto.randomUUID(),
    alone = crypto.randomUUID();
  const mark = (id: string, text: string, groupId?: string) => ({
    type: 'text',
    text,
    marks: [
      {
        type: 'memoryAnchor',
        attrs: {
          id,
          groupId: groupId || null,
          sourceId: null,
          hint: 'Prise de la Bastille',
          priority: 'medium',
        },
      },
    ],
  });
  const result = await page.request.post('/api/documents', {
    headers: { Origin: 'http://localhost:5174' },
    data: {
      title: 'Les indispensables, modèles et dates',
      layout: { format: 'A4', margin: 20, landscape: false },
      content: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: '1. LES INDISPENSABLES' }],
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Définitions fondamentales' }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Sécurité : prévenir les événements critiques pour les personnes, les équipements et l’environnement.',
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Fiabilité : capacité d’un système à remplir sa mission dans les conditions attendues.',
              },
            ],
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Le modèle de Reason' }],
          },
          {
            type: 'paragraph',
            content: [
              mark(alone, 'Reason (1993)'),
              {
                type: 'text',
                text: ' distingue les erreurs actives des erreurs latentes, qui agissent à des niveaux différents du système.',
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'La Révolution française débute en ' },
              mark(first, '1789', first),
              { type: 'text', text: '. La date ' },
              mark(second, '1789', first),
              {
                type: 'text',
                text: ' revient dans le texte et correspond à la même connaissance.',
              },
            ],
          },
        ],
      },
    },
  });
  expect(result.status()).toBe(201);
  const { id } = await result.json();
  await page.goto('/study/' + id);
  await expect(page.locator('.review-reveal')).toHaveCount(3);
  await expect(page.locator('.review-group-chip')).toHaveCount(2);
  await expect(page.locator('.review-group-chip')).toHaveText(['↔', '↔']);
  await expect(page.locator('.review-inline-select')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: /Évaluation du passage/ })).toHaveCount(0);
  await page.setViewportSize({ width: 920, height: 850 });
  await page.screenshot({ path: info.outputPath('reading-before-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'Révéler le passage 2' }).last().click();
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  const inspector = page.getByRole('complementary', { name: 'Évaluation du passage 2' });
  await expect(inspector).toBeVisible();
  await expect(inspector).toContainText('2 occurrences');
  await expect(
    inspector.getByRole('button', { name: 'Évaluer difficile le passage 2' }),
  ).toBeVisible();
  await expect(page.locator('.review-paper .review-grouped.review-revealed')).toHaveCount(2);
  await page.locator('.review-paper .review-grouped.review-revealed').first().hover();
  await expect(page.locator('.review-paper .review-grouped.review-group-hovered')).toHaveCount(2);
  await expect(
    page.locator('.review-paper .review-grouped-tools.review-group-hovered'),
  ).toHaveCount(2);
  await inspector.getByRole('button', { name: 'Évaluer difficile le passage 2' }).click();
  await expect(page.getByRole('status')).toHaveText('Difficulté enregistrée.');
  // Numeric grading continues to work while an inspector button still has focus.
  await page.keyboard.press('3');
  await expect(
    inspector.getByRole('button', { name: 'Évaluer facile le passage 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(
    inspector.getByRole('button', { name: 'Évaluer difficile le passage 2' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await inspector.getByRole('button', { name: 'Priorité haute du passage 2' }).click();
  await expect(page.getByRole('status')).toHaveText('Priorité enregistrée.');
  const rows = await (await page.request.get('/api/documents/' + id + '/anchors')).json();
  expect(rows.slice(1).map((r: any) => [r.difficulty, r.priority])).toEqual([
    ['hard', 'high'],
    ['hard', 'high'],
  ]);
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('reading-after-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'Masquer les couleurs des groupes' }).click();
  await expect(page.locator('.review-group-chip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Afficher les couleurs des groupes' }).click();
  await expect(page.locator('.review-group-chip')).toHaveCount(2);
  await page.getByRole('button', { name: 'Mode concentration' }).click();
  await expect(page.locator('.review-toolbar')).toBeHidden();
  await page.getByRole('button', { name: 'Quitter le mode concentration' }).click();
  await expect(page.locator('.review-toolbar')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(inspector).toBeVisible();
  await page.screenshot({ path: info.outputPath('reading-after-wide.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(inspector).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(
    true,
  );
  const panelBox = await inspector.boundingBox();
  expect(panelBox && panelBox.x >= 0 && panelBox.x + panelBox.width <= 390).toBe(true);
  await page.screenshot({ path: info.outputPath('reading-after-mobile.png'), fullPage: true });
});

test('partage public : le visiteur révise immédiatement sans bouton intermédiaire', async ({
  page,
}) => {
  test.setTimeout(80000);
  await register(page);
  await page.getByRole('button', { name: 'Nouveau document', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Contenu du document' });
  await editor.fill('Paris est la capitale de la France.');
  await selectText(page, 'Paris');
  await page.getByRole('button', { name: 'Créer un texte à trous', exact: true }).click();
  await saved(page);
  await page.getByRole('button', { name: 'Partager', exact: true }).click();
  await page.getByRole('button', { name: 'Créer le lien public' }).click();
  const linkField = page.getByRole('textbox', { name: 'Lien public' });
  await expect(linkField).toHaveValue(new RegExp('/s/[a-f0-9]{64}$'));
  const link = await linkField.inputValue();
  await expect(page.getByText('Lien actif')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Aperçu visiteur' })).toBeVisible();

  await page.goto(link);
  await expect(page.locator('.public-notebook')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Réviser', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lire le document', exact: true })).toHaveCount(0);
  await expect(page.locator('.review-reveal')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Recommencer la révision' })).toBeVisible();
  await page.getByRole('button', { name: 'Révéler le passage 1' }).click();
  const sharedInspector = page.getByRole('complementary', { name: 'Évaluation du passage 1' });
  await expect(sharedInspector).toBeVisible();
  await expect(sharedInspector).not.toContainText('Question 1 sur 1');
  await expect(sharedInspector.getByRole('button', { name: 'Question suivante' })).toHaveCount(0);
  await expect(sharedInspector.getByRole('button', { name: 'Question précédente' })).toHaveCount(0);
});
