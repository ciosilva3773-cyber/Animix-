import React from 'react';
import {
  CheckCircle2,
  Code2,
  Database,
  ExternalLink,
  Globe,
  Info,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Scale,
  ShieldCheck,
} from 'lucide-react';

import { APP_RELEASE } from '../data/appVersion';

const APP_VERSION = APP_RELEASE.version;

const TECH_INFO: Array<{ label: string; value: string }> = [
  { label: 'Versão', value: `${APP_VERSION} (Build ${APP_RELEASE.versionCode})` },
  { label: 'Plataforma', value: 'Web (PWA) · Android (APK)' },
  { label: 'Pacote Android', value: APP_RELEASE.appId },
  { label: 'Protocolo de addons', value: 'Stremio Addon API v3' },
  { label: 'Stack principal', value: 'React 19 · TypeScript · Tailwind · Express · Capacitor' },
  { label: 'Motor de vídeo', value: 'HTML5 · HLS.js' },
];

const METADATA_SOURCES: Array<{ name: string; role: string }> = [
  {
    name: 'AniList & Kitsu',
    role: 'Metadados públicos de animes, sinopses, gêneros, elenco e temporadas.',
  },
  {
    name: 'AniZip',
    role: 'Mapeamento oficial de identificadores de anime para evitar misturas com live-action.',
  },
  {
    name: 'MyAnimeList, AniList & Kitsu',
    role: 'Integrações opcionais para rastreamento de progresso, listas e notas externas.',
  },
  {
    name: 'Addons Stremio v3',
    role: 'Conectores externos opcionais configurados pelo próprio usuário.',
  },
];

const HIGHLIGHTS: string[] = [
  'Perfis individuais com proteção por PIN',
  'Contagem real de minutos assistidos na nuvem',
  'Sessão em grupo (Watch Party) com GIFs e figurinhas',
  'Filtro estrito de animes na busca por fontes',
  'Previsão ao vivo “Termina às HH:MM” no player',
  'Legendas personalizáveis e reprodução adaptativa HLS',
];

const OPEN_SOURCE_LIBS: string[] = [
  'React',
  'TypeScript',
  'Vite',
  'Tailwind CSS',
  'Express',
  'HLS.js',
  'Lucide Icons',
  'Firebase SDK',
];

export const AboutView: React.FC = () => {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-6 text-center space-y-3">
        <img
          src="/assets/brand/animix-logo.png"
          alt="Animix"
          className="h-14 sm:h-16 w-auto mx-auto object-contain drop-shadow-[0_6px_22px_rgba(229,35,56,0.28)]"
        />
        <div>
          <p className="text-[12px] text-[#A3A3A8]">Versão {APP_VERSION} · Cliente Web de Animes</p>
        </div>
        <p className="text-[13px] text-[#C8C8CE] max-w-lg mx-auto leading-relaxed">
          O Animix é uma interface web moderna para descobrir, organizar e reproduzir animes com
          perfis, estatísticas reais de exibição, sessões em grupo e compatibilidade com addons
          externos no formato Stremio.
        </p>
      </section>

      {/* Informações da versão */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <Info className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Versão e especificações</h3>
        </div>
        <div className="divide-y divide-white/6">
          {TECH_INFO.map((item) => (
            <div
              key={item.label}
              className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-4 text-[12.5px]"
            >
              <span className="text-[#A3A3A8]">{item.label}</span>
              <span className="text-white font-medium text-right">{item.value}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Contato, suporte e sugestões */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <MessageSquare className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
          <h3 className="text-[14.5px] font-semibold">Contato, suporte e sugestões</h3>
        </div>
        <p className="text-[12.5px] text-[#B5B5BC] leading-relaxed">
          Encontrou algum problema, precisa de suporte ou quer enviar sugestões para o Animix?
          Fale diretamente pelos canais abaixo:
        </p>
        <div className="space-y-2">
          <a
            href="tel:+557599974114"
            className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/8 hover:border-white/20 px-3.5 py-2.5 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/8 flex items-center justify-center text-white/85 shrink-0">
                <Phone className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-[#A3A3A8]">Telefone</div>
                <div className="text-[13px] font-medium text-white truncate">+55 75 9997-4114</div>
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-[#6E6E73] shrink-0" />
          </a>

          <a
            href="mailto:ciosilva3773@gmail.com"
            className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/8 hover:border-white/20 px-3.5 py-2.5 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/8 flex items-center justify-center text-white/85 shrink-0">
                <Mail className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-[#A3A3A8]">E-mail</div>
                <div className="text-[13px] font-medium text-white truncate">ciosilva3773@gmail.com</div>
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-[#6E6E73] shrink-0" />
          </a>

          <a
            href="https://instagram.com/goldwiinng"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/8 hover:border-white/20 px-3.5 py-2.5 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/8 flex items-center justify-center text-white/85 shrink-0">
                <Globe className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-[#A3A3A8]">Instagram</div>
                <div className="text-[13px] font-medium text-white truncate">@goldwiinng</div>
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-[#6E6E73] shrink-0" />
          </a>
        </div>
      </section>

      {/* Legalidade e isenção de responsabilidade */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5 text-white">
          <Scale className="w-4 h-4" style={{ color: 'var(--nuvio-accent)' }} />
          <h3 className="text-[14.5px] font-semibold">Legalidade e aviso legal</h3>
        </div>

        <div className="rounded-xl bg-black/40 border border-white/8 p-3.5 flex items-start gap-3">
          <ShieldCheck
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: 'var(--nuvio-accent)' }}
          />
          <p className="text-[12.5px] text-[#E5E5EA] leading-relaxed">
            <strong className="text-white">O Animix não hospeda conteúdo protegido ou ilegal.</strong>{' '}
            Nenhum vídeo, episódio, filme, arquivo torrent ou legenda é armazenado, enviado ou
            distribuído pelos servidores do aplicativo.
          </p>
        </div>

        <div className="space-y-2.5 text-[12.5px] text-[#B5B5BC] leading-relaxed">
          <p>
            <strong className="text-white">Como funciona:</strong> o app atua exclusivamente como
            uma biblioteca de metadados públicos e um player compatível com extensões (addons). Os
            fluxos de reprodução exibidos vêm exclusivamente de serviços externos adicionados ou
            selecionados pelo próprio usuário.
          </p>
          <p>
            <strong className="text-white">Responsabilidade de terceiros:</strong> o Animix não
            possui controle sobre a disponibilidade, qualidade, origem ou licenciamento dos links
            fornecidos por addons de terceiros. Cada usuário é responsável por verificar a
            legalidade das fontes utilizadas em seu país e respeitar as leis de direitos autorais.
          </p>
          <p>
            <strong className="text-white">Direitos autorais e remoções (DMCA):</strong> todos os
            nomes, sinopses, imagens, marcas e trilhas pertencem aos seus respectivos estúdios e
            detentores de direitos. Como o Animix não armazena arquivos de mídia, solicitações de
            remoção de conteúdo devem ser enviadas diretamente ao provedor ou servidor externo onde
            o material está hospedado.
          </p>
        </div>
      </section>

      {/* Privacidade e dados */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <Lock className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Privacidade e segurança</h3>
        </div>
        <div className="space-y-2 text-[12.5px] text-[#B5B5BC] leading-relaxed">
          <p>
            Quando você entra com sua conta Google, apenas suas preferências de aplicativo (perfis,
            lista, progresso, coleções, addons salvos e tempo real assistido) são sincronizadas na
            sua conta privada na nuvem.
          </p>
          <p>
            As conexões opcionais de rastreamento (<strong className="text-white">MyAnimeList</strong>,{' '}
            <strong className="text-white">AniList</strong> e{' '}
            <strong className="text-white">Kitsu</strong>) são processadas por autenticação
            segura no servidor, sem expor chaves privadas ou credenciais no navegador.
          </p>
        </div>
      </section>

      {/* Código-fonte e licenças */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <Code2 className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Código-fonte e licenças</h3>
        </div>
        <p className="text-[12.5px] text-[#B5B5BC] leading-relaxed">
          O Animix é uma aplicação web inspirada em clientes modernos de biblioteca de mídia,
          desenvolvida sobre bibliotecas open source sob licenças permissivas (MIT e Apache-2.0). O
          código-fonte e as atualizações desta instância são gerenciados diretamente pelo
          administrador do aplicativo.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {OPEN_SOURCE_LIBS.map((lib) => (
            <div
              key={lib}
              className="rounded-lg bg-black/35 border border-white/8 px-2.5 py-2 text-[11.5px] text-[#D1D1D6] text-center"
            >
              {lib}
            </div>
          ))}
        </div>
      </section>

      {/* Fontes de metadados */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <Database className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Fontes de dados e integrações</h3>
        </div>
        <div className="divide-y divide-white/6">
          {METADATA_SOURCES.map((src) => (
            <div key={src.name} className="py-2.5 first:pt-1 last:pb-0 space-y-0.5">
              <div className="text-[13px] font-medium text-white flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#7A7A82] shrink-0" />
                {src.name}
              </div>
              <p className="text-[12px] text-[#A3A3A8] pl-5 leading-relaxed">{src.role}</p>
            </div>
          ))}
        </div>
        <p className="text-[11.5px] text-[#7A7A82] pt-1 leading-relaxed">
          O Animix é um projeto independente e não é afiliado, patrocinado ou endossado por
          MyAnimeList, AniList, Kitsu, AniZip ou Stremio.
        </p>
      </section>

      {/* Recursos incluídos */}
      <section className="rounded-2xl bg-[#171717] border border-white/10 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-white">
          <Layers className="w-4 h-4 text-[#A3A3A8]" />
          <h3 className="text-[14.5px] font-semibold">Principais recursos</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {HIGHLIGHTS.map((item) => (
            <div
              key={item}
              className="flex items-start gap-2 text-[12.5px] text-[#C8C8CE] leading-snug"
            >
              <CheckCircle2
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                style={{ color: 'var(--nuvio-accent)' }}
              />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </section>

      <p className="text-center text-[11px] text-[#6E6E73] pt-1">
        Animix · Versão {APP_VERSION} · Interface web independente para organização de animes
      </p>
    </div>
  );
};
