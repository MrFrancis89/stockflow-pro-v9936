// export.js — StockFlow Pro v9.9.6
// ══════════════════════════════════════════════════════════════════
// Módulo extraído de main.js (v9.9.5 — decomposição do God Object).
// v9.9.6 — importarJSON() com validação de schema completa:
//   • Limite de 1000 itens por array
//   • Cada item de estoque validado: n (string), q (string),
//     u (unidade válida), c (boolean), min/max (number|null),
//     minUnit/maxUnit (unidade válida|null)
//   • Itens de lfItens validados: n, q, p, fone (todos os tipos)
//   • lfOrcamento: number positivo
//   • Erros exibem mensagem específica ao usuário
//   • Itens inválidos são descartados; importação prossegue com o
//     que for aproveitável (degradação elegante)
// Exporta: exportarJSON, importarJSON, compartilharEstoque, gerarTextoEstoque
// ══════════════════════════════════════════════════════════════════

import { darFeedback, copiarParaClipboard } from './utils.js';
import { mostrarToast } from './toast.js';
import { mostrarConfirmacao } from './confirm.js';
import {
    carregarDados, salvarDados,
    carregarOcultos, salvarOcultos,
    carregarMeus, salvarMeus,
    carregarItensLF, salvarItensLF,
    carregarOrcamentoLF, salvarOrcamentoLF,
    carregarHistoricoCompleto, mesclarHistorico,
    fbPushTudo,
} from './storage.js';
import { coletarDadosDaTabela } from './tabela.js';
import { recarregarDados } from './reload.js';

// ── Constantes de validação ───────────────────────────────────────

const UNIDADES_VALIDAS = new Set(['kg','g','ml','L','uni','pct','cx','bld','crt','frd','rl']);
const MAX_ITENS        = 1000;

// ── Validadores privados ──────────────────────────────────────────

/**
 * Verifica se um valor é string não vazia após trim.
 */
function _isStringNaoVazia(v) {
    return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Valida e sanitiza um item de estoque.
 * Retorna o item normalizado ou null se inválido.
 */
function _validarItemEstoque(item) {
    if (!item || typeof item !== 'object') return null;

    // n: obrigatório, string não vazia, máx 200 chars
    const n = typeof item.n === 'string' ? item.n.trim().slice(0, 200) : '';
    if (!n) return null;

    // q: string (pode ser vazio), máx 30 chars
    const q = typeof item.q === 'string' ? item.q.trim().slice(0, 30) : '';

    // u: deve ser unidade válida; fallback para 'uni'
    const u = UNIDADES_VALIDAS.has(item.u) ? item.u : 'uni';

    // c: boolean
    const c = item.c === true;

    // min / max: number ou null
    const min = (typeof item.min === 'number' && isFinite(item.min) && item.min >= 0)
        ? item.min : null;
    const max = (typeof item.max === 'number' && isFinite(item.max) && item.max >= 0)
        ? item.max : null;

    // minUnit / maxUnit: unidade válida ou null
    const minUnit = UNIDADES_VALIDAS.has(item.minUnit) ? item.minUnit : null;
    const maxUnit = UNIDADES_VALIDAS.has(item.maxUnit) ? item.maxUnit : null;

    return { n, q, u, c, min, max, minUnit, maxUnit };
}

/**
 * Valida e sanitiza um item da Lista Fácil.
 * Retorna o item normalizado ou null se inválido.
 */
function _validarItemLF(item) {
    if (!item || typeof item !== 'object') return null;

    const n = typeof item.n === 'string' ? item.n.trim().slice(0, 200) : '';
    if (!n) return null;

    const id   = typeof item.id === 'number' ? item.id : Date.now();
    const q    = (typeof item.q === 'number' && isFinite(item.q) && item.q >= 0) ? item.q : 1;
    const p    = (typeof item.p === 'number' && isFinite(item.p) && item.p >= 0) ? item.p : 0;
    const fone = typeof item.fone === 'string' ? item.fone.trim().slice(0, 30) : '';

    return { id, n, q, p, fone };
}

/**
 * Valida e sanitiza um array de itens usando um validador.
 * Descarta itens inválidos e limita ao MAX_ITENS.
 * Retorna { itens: Array, descartados: number }.
 */
function _validarArray(arr, validador) {
    if (!Array.isArray(arr)) return { itens: [], descartados: 0 };

    const limitado   = arr.slice(0, MAX_ITENS);
    const validos    = [];
    let   descartados = 0;

    for (const item of limitado) {
        const sanitizado = validador(item);
        if (sanitizado) validos.push(sanitizado);
        else descartados++;
    }

    return { itens: validos, descartados };
}

/**
 * Valida o payload JSON completo.
 * Retorna { ok: boolean, dados: object, erros: string[] }.
 */
function _validarPayload(d) {
    const erros = [];

    if (!d || typeof d !== 'object') {
        return { ok: false, dados: null, erros: ['Formato de arquivo inválido.'] };
    }

    // Estoque
    const { itens: estoque, descartados: descEst } = _validarArray(d.estoque, _validarItemEstoque);
    if (descEst > 0) erros.push(`${descEst} item(s) de estoque com formato inválido foram ignorados.`);
    if (d.estoque !== undefined && !Array.isArray(d.estoque)) {
        erros.push('Campo "estoque" não é um array — ignorado.');
    }

    // Ocultos: array de strings
    const ocultos = Array.isArray(d.ocultos)
        ? d.ocultos.filter(v => _isStringNaoVazia(v)).slice(0, MAX_ITENS)
        : [];

    // Meus: array de objetos { n, u }
    const meus = Array.isArray(d.meus)
        ? d.meus
            .filter(m => m && _isStringNaoVazia(m.n))
            .map(m => ({ n: String(m.n).trim().slice(0, 200), u: UNIDADES_VALIDAS.has(m.u) ? m.u : 'uni' }))
            .slice(0, MAX_ITENS)
        : [];

    // Lista Fácil — itens
    const { itens: lfItens, descartados: descLF } = _validarArray(d.lfItens, _validarItemLF);
    if (descLF > 0) erros.push(`${descLF} item(s) da Lista Fácil com formato inválido foram ignorados.`);

    // lfOrcamento: number positivo
    const lfOrcamento = (typeof d.lfOrcamento === 'number' && isFinite(d.lfOrcamento) && d.lfOrcamento > 0)
        ? d.lfOrcamento : null;

    // lfHistorico: objeto (validação superficial — estrutura interna é complexa)
    const lfHistorico = (d.lfHistorico && typeof d.lfHistorico === 'object' && !Array.isArray(d.lfHistorico))
        ? d.lfHistorico : null;

    // Arquivo válido se tiver pelo menos o array de estoque
    const ok = Array.isArray(d.estoque);
    if (!ok) erros.push('O arquivo não contém um campo "estoque" válido.');

    return {
        ok,
        dados: { estoque, ocultos, meus, lfItens, lfOrcamento, lfHistorico },
        erros,
    };
}

// ── API pública ───────────────────────────────────────────────────

/**
 * Gera o texto formatado do estoque para compartilhamento.
 * Itens ordenados alfabeticamente, formato WhatsApp-friendly.
 * @returns {string}
 */
export function gerarTextoEstoque() {
    const dados = coletarDadosDaTabela();
    const hoje  = new Date().toLocaleDateString('pt-BR');
    const itens = [...dados]
        .sort((a, b) => a.n.localeCompare(b.n, 'pt-BR', { sensitivity: 'base' }))
        .map(d => d.n + (d.q ? ' — ' + d.q + ' ' + d.u : ''));
    return `*ESTOQUE*\n*${hoje}*\n\n` + itens.join('\n') + '\n';
}

/**
 * Exporta todos os dados do app como arquivo JSON para download.
 * @param {string} versao - Versão atual do app (injetada pelo chamador)
 */
export function exportarJSON(versao) {
    darFeedback('medium');
    const payload = {
        v:           versao || 'desconhecida',
        estoque:     carregarDados()             || [],
        ocultos:     carregarOcultos()           || [],
        meus:        carregarMeus()              || [],
        lfItens:     carregarItensLF()           || [],
        lfOrcamento: carregarOrcamentoLF()       || 3200,
        lfHistorico: carregarHistoricoCompleto() || {},
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href         = url;
    a.download     = `stockflow_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    mostrarToast('Lista salva!');
}

/**
 * Importa dados de um arquivo JSON com validação completa de schema.
 * Itens inválidos são descartados; a importação prossegue com o que
 * for aproveitável. Erros são exibidos ao usuário antes da confirmação.
 * @param {File} file
 */
export function importarJSON(file) {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
        let d;
        try {
            d = JSON.parse(e.target.result);
        } catch {
            mostrarToast('Arquivo inválido — não é um JSON bem formado.');
            return;
        }

        const { ok, dados, erros } = _validarPayload(d);

        if (!ok) {
            mostrarToast('Arquivo inválido: ' + erros[0]);
            return;
        }

        // Monta mensagem de confirmação com avisos de descarte, se houver
        const avisos  = erros.length > 0
            ? '\n\nAvisos:\n' + erros.map(e => '• ' + e).join('\n')
            : '';
        const totalEst = dados.estoque.length;
        const msg = `Carregar ${totalEst} item(s) do arquivo?\n`
                  + `Os dados atuais serão substituídos.${avisos}`;

        mostrarConfirmacao(msg, async () => {
            if (dados.estoque.length > 0)  salvarDados(dados.estoque);
            if (dados.ocultos.length > 0)  salvarOcultos(dados.ocultos);
            if (dados.meus.length > 0)     salvarMeus(dados.meus);
            if (dados.lfItens.length > 0)  salvarItensLF(dados.lfItens);
            if (dados.lfOrcamento !== null) salvarOrcamentoLF(dados.lfOrcamento);
            if (dados.lfHistorico !== null) mesclarHistorico(dados.lfHistorico);
            await fbPushTudo();
            recarregarDados({ toast: `${totalEst} item(s) importados com sucesso!` });
        });
    };
    reader.readAsText(file);
}

/**
 * Compartilha o estoque via Web Share API ou copia para clipboard
 * como fallback.
 */
export function compartilharEstoque() {
    darFeedback();
    const texto = gerarTextoEstoque();
    if (navigator.share) navigator.share({ text: texto });
    else copiarParaClipboard(texto);
}
