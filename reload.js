// reload.js — StockFlow Pro v9.9.5
// ══════════════════════════════════════════════════════════════════
// Módulo extraído em v9.9.5 — eliminação de location.reload() como
// mecanismo de atualização de estado.
//
// PROBLEMA (pré-v9.9.5):
//   location.reload() era chamado em 4 pontos após escrita no
//   localStorage: restaurar lista padrão, restaurar snapshot,
//   importar JSON e restaurar da nuvem. Cada reload:
//     • Destruía o estado de scroll (posição volta para o topo)
//     • Fechava modais e overlays abertos
//     • Reiniciava toda a cadeia Firebase auth (300–500 ms extras)
//     • Descartava qualquer estado de UI transitório
//     • Causava flash branco visível no iOS Safari
//
// SOLUÇÃO — recarregarDados():
//   Lê dados frescos do localStorage → atualiza appStore →
//   re-renderiza só o que mudou → dispara evento para módulos
//   secundários (Lista Fácil) → scroll para o topo.
//   Tempo de execução: ~10–20 ms vs ~500 ms de um reload completo.
//
// CASO NÃO COBERTO — logout (auth.js):
//   fbSignOut() reseta o estado interno do Firebase SDK. Re-exibir
//   o login overlay corretamente exigiria re-executar toda a lógica
//   de initAuth(). O location.reload() nesse ponto é justificado e
//   mantido — é genuinamente uma reinicialização do app.
// ══════════════════════════════════════════════════════════════════

import { carregarDados }        from './storage.js';
import { renderizarListaCompleta } from './ui.js';
import { atualizarDropdown }    from './dropdown.js';
import { atualizarPainelCompras } from './compras.js';
import { verificarAlertas }     from './alerta.js';
import { initSwipe }            from './swipe.js';
import { mostrarToast }         from './toast.js';
import appStore                 from './store.js';

/**
 * Atualiza a UI com os dados mais recentes do localStorage,
 * sem recarregar a página.
 *
 * Deve ser chamado após qualquer operação que escreva no localStorage
 * e que antes usava location.reload() para efetivar a mudança visual:
 *   - restaurarListaPadrao()
 *   - restaurarSnapshot()
 *   - importarJSON()
 *   - fbPullPrincipal() (restaurar da nuvem)
 *
 * @param {object} [opcoes]
 * @param {string|null} [opcoes.toast]  - Mensagem a exibir via mostrarToast (opcional).
 *                                        Passa null para não exibir.
 * @param {boolean}     [opcoes.scrollTopo=true] - Se true, faz scroll para o topo.
 */
export function recarregarDados({ toast = null, scrollTopo = true } = {}) {
    // 1. Lê dados frescos do localStorage (escritos pelo caller)
    const dados = carregarDados() || [];

    // 2. Atualiza store — sem gravar de volta no localStorage
    //    (carregarDados já retornou o que está lá)
    appStore.set({ estoqueItens: dados });

    // 3. Re-renderiza a tabela de estoque
    renderizarListaCompleta(dados);

    // 4. Atualiza painel de compras e badge de alertas
    atualizarDropdown();
    atualizarPainelCompras();
    verificarAlertas();

    // 5. Re-inicia swipe nos novos <tr> (DOM foi reconstruído em 3)
    initSwipe();

    // 6. Notifica módulos secundários (Lista Fácil, etc.)
    //    Cada módulo decide por conta própria se precisa re-renderizar.
    document.dispatchEvent(new CustomEvent('sf:dados-recarregados'));

    // 7. Feedback opcional
    if (toast) mostrarToast(toast);
    if (scrollTopo) window.scrollTo({ top: 0, behavior: 'instant' });
}
