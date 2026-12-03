// Vistoria Amazonas no celular: abre o app web (pagina.js, já dentro do app, funciona sem internet)
// e cuida do que só o celular faz: compartilhar o PDF e o botão "voltar" do Android.
import { useEffect, useRef, useState } from "react";
import { Alert, BackHandler, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import pagina from "./pagina";

// Endereço "de mentira" que dá à página um lugar fixo para guardar as vistorias no celular.
const ENDERECO_BASE = "https://lmatv.github.io/vistoria-caminhao/";

function base64ParaBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function compartilharPdf(nome, base64) {
  const arquivo = new File(Paths.cache, nome);
  if (arquivo.exists) arquivo.delete();
  arquivo.create();
  arquivo.write(base64ParaBytes(base64));
  if (!(await Sharing.isAvailableAsync())) throw new Error("Compartilhar não está disponível neste celular.");
  await Sharing.shareAsync(arquivo.uri, { mimeType: "application/pdf", dialogTitle: "Enviar relatório da vistoria", UTI: "com.adobe.pdf" });
}

export default function App() {
  const web = useRef(null);
  const [podeVoltar, setPodeVoltar] = useState(false);

  // Botão "voltar" do Android volta de tela dentro do app em vez de fechar.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (podeVoltar && web.current) { web.current.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [podeVoltar]);

  async function aoReceber(evento) {
    let msg;
    try { msg = JSON.parse(evento.nativeEvent.data); } catch { return; }
    if (msg.tipo === "pdf") {
      try { await compartilharPdf(msg.nome, msg.base64); }
      catch (e) { Alert.alert("Não deu para compartilhar", String(e?.message || e)); }
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={estilos.tela} edges={["top", "bottom"]}>
        <StatusBar style="light" backgroundColor="#0F5132" />
        <View style={estilos.tela}>
          <WebView
            ref={web}
            source={{ html: pagina, baseUrl: ENDERECO_BASE }}
            originWhitelist={["*"]}
            javaScriptEnabled
            domStorageEnabled
            allowFileAccess
            setSupportMultipleWindows={false}
            onMessage={aoReceber}
            onNavigationStateChange={n => setPodeVoltar(n.canGoBack)}
            style={estilos.web}
          />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: "#0F5132" },
  web: { flex: 1, backgroundColor: "#E8EBE8" },
});
