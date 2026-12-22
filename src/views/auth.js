import { esc } from '../lib/texto.js';
import { erroDoCampo, attrsCampo, resumoErros } from './comuns.js';

export function renderLogin({ valores = {}, erros = {}, csrf, proximo = '' }) {
  const v = { email: '', ...valores };
  return `<section class="entrar-caixa">
    <p class="cat">ÁREA DO @USER</p>
    <h1>Entrar no blog</h1>
    <p class="lead">Use o e-mail e a senha da sua conta para comentar, moderar ou abrir o painel.</p>
    ${resumoErros(erros)}
    <form method="post" action="/entrar" novalidate>
      <input type="hidden" name="_csrf" value="${esc(csrf)}">
      <input type="hidden" name="proximo" value="${esc(proximo)}">
      <div class="campo">
        <label for="entrar-email">E-mail</label>
        <input id="entrar-email" type="email" name="email" value="${esc(v.email)}" autocomplete="username"${attrsCampo(erros, 'email')}>
        ${erroDoCampo(erros, 'email')}
      </div>
      <div class="campo">
        <label for="entrar-senha">Senha</label>
        <input id="entrar-senha" type="password" name="senha" autocomplete="current-password"${attrsCampo(erros, 'senha')}>
        ${erroDoCampo(erros, 'senha')}
      </div>
      <button class="btn" type="submit">Entrar</button>
    </form>
  </section>`;
}
