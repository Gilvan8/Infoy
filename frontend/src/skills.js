export const SKILLS = [
  {
    label: '💰 Vendas',
    texto: 'MODO VENDAS — CRIA PRA MIM crie uma landing page de vendas completa em um único HTML, pronta e ajustada: título forte, benefício principal, prova social, preço/oferta, garantia e botão de ação bem visível (comprar/chamar no WhatsApp). Responsiva, com HTML, CSS e JavaScript no mesmo arquivo.',
  },
  {
    label: '👤 Portfólio',
    texto: 'CRIA PRA MIM — crie uma página de portfólio completa em um único HTML, pronta e ajustada: topo com nome e especialidade, projetos/trabalhos com descrição, habilidades e botão de contato. Responsiva, com HTML, CSS e JavaScript no mesmo arquivo.',
  },
  {
    label: '🎮 Jogo',
    texto: 'CRIA PRA MIM — crie um jogo completo e jogável em um único HTML, pronto e ajustado: tela do jogo funcionando, pontuação, instruções simples e botão de reiniciar. Responsivo, com HTML, CSS e JavaScript no mesmo arquivo.',
  },
  {
    label: '📋 Formulário',
    texto: 'CRIA PRA MIM — crie uma página com formulário completo em um único HTML, pronta e ajustada: título, campos com rótulo (nome, contato e mensagem), validação simples, botão de enviar bem visível e mensagem de sucesso ao enviar. Responsiva.',
  },
  {
    label: '📚 Estudos',
    texto: 'MODO ESTUDO — CRIA PRA MIM crie uma página de estudo completa em um único HTML, pronta e ajustada: conteúdo em tópicos claros e simples, exemplos práticos e exercícios no fim. Responsiva, com HTML, CSS e JavaScript no mesmo arquivo.',
  },
];

export function montarTextoSkill(skill, profissaoAtual) {
  const prof = !profissaoAtual || profissaoAtual === 'geral' ? 'modo geral' : profissaoAtual;
  return `${skill.texto} Profissão atual: ${prof}. Entregue já pronto e ajustado, sem perguntas.`;
}
