import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKILLS, montarTextoSkill } from '../../frontend/src/skills.js';

const COMANDOS_INICIO = [
  'MODO VENDAS — CRIA PRA MIM',
  'CRIA PRA MIM —',
  'CRIA PRA MIM —',
  'CRIA PRA MIM —',
  'MODO ESTUDO — CRIA PRA MIM',
];

test('existem exatamente as 5 skills, na ordem certa', () => {
  assert.deepEqual(
    SKILLS.map((s) => s.label),
    ['💰 Vendas', '👤 Portfólio', '🎮 Jogo', '📋 Formulário', '📚 Estudos'],
  );
});

for (const [profissao, profEsperada] of [
  ['geral', 'modo geral'],
  ['Designer', 'Designer'],
  ['', 'modo geral'],
]) {
  test(`cada skill traz comando e profissão certa (profissão="${profissao || '(vazia)'}")`, () => {
    SKILLS.forEach((skill, i) => {
      const texto = montarTextoSkill(skill, profissao);
      assert.ok(
        texto.startsWith(COMANDOS_INICIO[i]),
        `${skill.label}: devia começar com "${COMANDOS_INICIO[i]}", veio "${texto.slice(0, 40)}"`,
      );
      assert.ok(
        texto.includes(`Profissão atual: ${profEsperada}.`),
        `${skill.label}: devia ter "Profissão atual: ${profEsperada}."`,
      );
      assert.ok(
        texto.endsWith('Entregue já pronto e ajustado, sem perguntas.'),
        `${skill.label}: devia terminar com o fecho padrão`,
      );
    });
  });
}
