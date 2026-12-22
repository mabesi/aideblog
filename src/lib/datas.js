const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function paraData(valor) {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function dataCurta(valor) {
  const d = paraData(valor);
  if (!d) return '';
  return `${String(d.getUTCDate()).padStart(2, '0')} ${MESES_CURTOS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function dataLonga(valor) {
  const d = paraData(valor);
  if (!d) return '';
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

export function dataHoraPainel(valor) {
  const d = paraData(valor);
  if (!d) return '';
  const dia = String(d.getUTCDate()).padStart(2, '0');
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const hora = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dia}/${mes}/${d.getUTCFullYear()} às ${hora}:${min} UTC`;
}

export function isoParaInputDateTime(valor) {
  if (!valor) return '';
  const d = paraData(valor);
  if (!d) return '';
  return d.toISOString().slice(0, 16);
}

export function nomeMesAno(ano, mes) {
  return `${MESES[mes - 1]} de ${ano}`;
}

export function mesCurtoAno(ano, mes) {
  return `${MESES_CURTOS[mes - 1]} ${ano}`;
}

export function mesAnoRotulo(ano, mes) {
  const nome = MESES[mes - 1] || '';
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${ano}`;
}

export function formatarNumero(n) {
  return new Intl.NumberFormat('pt-BR').format(Number(n) || 0);
}

export function agoraIso(agora = new Date()) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export function parseDataEntrada(valor) {
  if (valor === undefined || valor === null) return { vazio: true };
  const texto = String(valor).trim();
  if (!texto) return { vazio: true };
  const d = new Date(texto);
  if (Number.isNaN(d.getTime())) return { erro: true };
  return { data: d };
}
