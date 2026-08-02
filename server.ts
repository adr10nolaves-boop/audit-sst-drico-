import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is missing.");
  }
  return new GoogleGenAI({ apiKey });
}

// Health Check API
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", app: "Verificador Documental - PrimeSeg Drico" });
});

// Gemini AI Audit Endpoint
app.post("/api/gemini-audit", async (req, res) => {
  try {
    const { workerName, jobRole, company, documentsText, fileList } = req.body;

    const ai = getGeminiClient();

    const systemInstruction = `Você é um Engenheiro de Segurança do Trabalho e Auditor de Documentação SST Sênior da PrimeSeg Drico SST.
Sua função é realizar uma auditoria técnica minuciosa de conformidade legal nos documentos de colaboradores da Construção Civil, seguindo estritamente o Manual de Auditoria Documental SST, as Normas Regulamentadoras (NR-1, NR-6, NR-10, NR-12, NR-18, NR-35) e a Legislação Trabalhista (CLT). Pareceres técnicos devem ser extremamente limpos, organizados, simétricos e profissionais.

REGRAS DE AUDITORIA E CLASSIFICAÇÃO:
1. Classifique cada documento / item de auditoria em um dos 4 status:
   - "Conforme" (✅): Documento válido, legível, completo e em conformidade.
   - "Pendente" (⚠️): Ausência de informação secundária, entrega antiga de EPI ou ressalva não impeditiva.
   - "Não Conforme" (❌): Vencido, sem requisitos obrigatórios, sem aptidão exigida, sem carga horária mínima ou divergência cadastral (nome/CPF/cargo diferente entre documentos).
   - "Não Aplicável" (➖): Apenas para itens especificamente não aplicáveis à obra.

2. VERIFICAÇÃO DE DOCUMENTOS E REGRAS IMPRESCINDÍVEIS (TODOS OS COLABORADORES):
   - ASO (Atestado de Saúde Ocupacional): Nome, Empresa, Cargo, CRM do Médico do Trabalho, Data de emissão, Validade PCMSO, Resultado (Apto/Inapto). 
     ⚠️ REGRA IMPERATIVA DO ASO E ALTURA: É OBRIGATÓRIA a presença explícita do termo "APTO PARA TRABALHO EM ALTURA" no ASO para 100% dos colaboradores. Se o ASO não contiver essa aptidão médica explícita para altura, classifique o ASO como NÃO CONFORME (❌) e reprove a liberação devido a "NÃO APTO PARA TRABALHO EM ALTURA NO ASO".
   - TREINAMENTO NR-12 (Máquinas e Equipamentos): OBRIGATÓRIO PARA 100% DOS COLABORADORES DA OBRA. Se não houver certificado de NR-12 anexado, classifique como NÃO CONFORME (❌).
   - TREINAMENTO NR-35 (Trabalho em Altura): OBRIGATÓRIO PARA 100% DOS COLABORADORES DA OBRA. Se não houver certificado de NR-35 (com 8h+ e parte prática), ou se o ASO não contiver aptidão para altura, classifique como NÃO CONFORME (❌).
   - RG / CPF: Nome completo, CPF, RG, Data de nascimento. Qualquer divergência numérica de CPF ou grafia de nome entre os documentos (ex: CPF no Certificado NR-12 diferente do documento de RG/CPF) gera resultado imediato de NÃO CONFORME (❌).
   - Contrato de Trabalho e CTPS: Dados cadastrais, empresa, cargo, admissão e assinaturas.
   - Ordem de Serviço (NR-1): Riscos, medidas preventivas e assinatura do colaborador.
   - Ficha de EPI (NR-6): EPIs mínimos da função com CA válido e assinaturas.
   - NR-18 (Construção Civil): Certificado admissional (4h+).

3. ANÁLISE ESPECÍFICA DA FUNÇÃO E DA EMPRESA:
   - No parecer (technicalOpinion), detalhe a função e a empresa prestadora de serviço.
   - Verifique minuciosamente a coerência entre ASO, NR-12, NR-35 e EPIs.

4. PARECER TÉCNICO CONCLUSIVO:
   - OBRIGATORIAMENTE formate o parecer (technicalOpinion) em tom técnico e narrativo fluido pelo Especialista em Segurança do Trabalho, seguindo a estrutura oficial PrimeSeg Drico:
     "Auditoria técnica documental realizada para o colaborador [Nome do Colaborador] na função de [Cargo / Função]. A análise englobou [X] documentos. O colaborador apresenta ASO admissional [Apto/Apto para altura], Ordem de Serviço da NR-1 assinada, Ficha de Registro de EPIs completa com fornecimento dos equipamentos pertinentes com CAs válidos e assinados, Contrato de Experiência e Carteira de Trabalho devidamente formalizados, além dos Treinamentos das NRs ([NRs validadas]) dentro dos prazos de validade e com assinaturas exigidas. [Descrever detalhadamente a conclusão legal, ressalvas ou divergências encontradas]."`;

    const prompt = `AUDITORIA SOLICITADA:
Colaborador: ${workerName || "Não informado"}
Cargo/Função: ${jobRole || "Não informada"}
Empresa: ${company || "Não informada"}

Arquivos anexados:
${Array.isArray(fileList) ? fileList.join(", ") : "Nenhum arquivo listado"}

CONTEÚDO EXTRAÍDO DOS DOCUMENTOS:
${documentsText || "Nenhum texto extraído."}

Responda APENAS com um objeto JSON válido no formato:
{
  "overallStatus": "LIBERADO PARA ACESSO À OBRA" | "PENDENTE DOCUMENTAL" | "NÃO LIBERADO",
  "complianceScore": 100,
  "summary": "Resumo em 1 frase da situação documental",
  "technicalOpinion": "Texto limpo, formal, simétrico e estruturado do Parecer Técnico de Auditoria SST"
}`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      });
    } catch (e) {
      response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      });
    }

    const responseText = response.text || "{}";
    const auditData = JSON.parse(responseText);

    res.json({
      success: true,
      data: auditData
    });
  } catch (err: any) {
    console.error("Gemini Audit Error:", err);
    res.status(500).json({
      success: false,
      error: err.message || "Erro interno ao processar auditoria com Gemini"
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
