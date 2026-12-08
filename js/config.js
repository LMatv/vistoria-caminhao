/* Configuração do servidor e do Google Maps.
   Estas chaves são PÚBLICAS por natureza (vão para o celular de qualquer jeito):
   a segurança vem das regras do banco (RLS) e da restrição de domínio da chave do Google.
   NUNCA coloque aqui a "service_role key" do Supabase nem a chave do servidor do Google (Routes).
   Deixando em branco, o app funciona como antes: só a vistoria, sem servidor.               */
const CONFIG = {
  supabaseUrl: "https://gvjdbyyidmnkfnqbulgm.supabase.co",           // projeto vistoria-amazonas (São Paulo)
  supabaseAnon: "sb_publishable_HPsu9po04dqwvoVJ1FwDSw_yW8ai2Cv",   // Supabase → Settings → API Keys → "Publishable key"
  googleMapsKey: "",      // chave do NAVEGADOR (restrita a lmatv.github.io e localhost)
};
