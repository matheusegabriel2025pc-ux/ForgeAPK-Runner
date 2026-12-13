# ForgeAPK Runner

Este é o serviço de compilação que faltava ao painel. Ele recebe um ZIP contendo `index.html`, empacota o site com Capacitor e tenta gerar um APK debug Android.

## Importante
- O serviço precisa ser hospedado em um servidor Linux com Docker.
- O HTML sozinho não consegue instalar Android SDK/Gradle nem compilar APK.
- Configure `FORGEAPK_API_KEY` como segredo no servidor. Nunca coloque a chave dentro de um HTML público.
- Configure `ALLOWED_ORIGIN` com a origem do painel publicado.
- APK debug é para testes; publicação na Play Store exige assinatura/release e revisão adicional.
- O projeto web precisa funcionar offline ou carregar seus recursos de forma compatível dentro de WebView.
- Permissões sensíveis exigem plugins nativos e código de solicitação em tempo de execução; apenas marcar uma caixa não concede câmera, microfone ou localização.

## Executar com Docker
```bash
docker build -t forgeapk-runner .
docker run --rm -p 8080:8080 \
  -e FORGEAPK_API_KEY='sua-chave-forte' \
  -e ALLOWED_ORIGIN='https://seu-painel.example' \
  forgeapk-runner
```

Teste:
```bash
curl http://localhost:8080/health
```

## Endpoint
`POST /api/build`

Headers:
`x-api-key: SUA_CHAVE`

Multipart form:
- `project`: arquivo ZIP
- `appName`: nome exibido
- `appId`: package name, por exemplo `com.exemplo.app`
- `version`: versão informativa

Resposta em sucesso: arquivo `.apk` (debug).
Resposta em falha: JSON com `error`.

## Limitações desta primeira versão
- Um build por requisição, sem fila persistente.
- Não salva histórico no servidor.
- Não assina APK de release.
- Não configura plugins nativos para câmera/microfone/localização/notificações.
- Faça deploy somente em ambiente confiável: arquivos de projetos são código não confiável.
