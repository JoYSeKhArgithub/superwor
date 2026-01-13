import { GoogleGenerativeAI } from '@google/generative-ai';
import { Document } from '@langchain/core/documents';
import dotenv from 'dotenv';

dotenv.config();

// Initialize with better error handling
let genAI;
let model;

try {
  const apiKey = process.env.GEMINI_API;
  if (!apiKey) {
    throw new Error('GEMINI_API environment variable is not set');
  }
  
  genAI = new GoogleGenerativeAI(apiKey);
  model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    // Optional: Add generation config
    generationConfig: {
      temperature: 0.2,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 1024,
    },
  });
  console.log("Gemini model initialized successfully");
} catch (error) {
  console.error("Failed to initialize Gemini:", error);
  throw error;
}

export const aiSummariseCommit = async (diff: string) => {
  if (!model) {
    console.error("Model not initialized");
    return '';
  }

  try {
    console.log("Generating summary for diff...");
    
    const prompt = `You are an expert programmer, and you are trying to summarize a git diff.
Reminders about the git diff format:
For every file, there are a few metadata lines, like (for example):
\`\`\`
diff --git a/lib/index.js b/lib/index.js
index aadf691 .. bfef603 100644
--- a/lib/index.js
+++ b/lib/index.js
\`\`\`
This means that 'lib/index.js' was modified in this commit. Note that this is only an example.
Then there is a specifier of the lines that were modified.
A line starting with '+' means it was added.
A line that starting with '-' means that line was deleted.
A line that starts with neither '+' nor '-' is code given for context and better understanding.
It is not part of the diff.

EXAMPLE SUMMARY COMMENTS:
\`\`\`
Raised the amount of returned recordings from '10' to '100' [packages/server/recordings_api.ts], [packages/server/constants.ts]
Fixed a typo in the github action name [.github/workflows/gpt-commit-summarizer.yml]
Moved the 'octokit' initialization to a separate file [src/octokit.ts]. [src/index.ts]
Added an OpenAI API for completions [packages/utils/apis/openai.ts]
Lowered numeric tolerance for test files
\`\`\`

Most commits will have less comments than this examples list.
The last comment does not include the file names because there were more than two relevant files in the hypothetical commit.
Do not include parts of the example in your summary.
It is given only as an example of appropriate comments.

Please summarize the following diff file concisely:

${diff}`;

    console.log("Sending request to Gemini...");
    const result = await model.generateContent(prompt);
    
    // Log the full response structure for debugging
    console.log("Full API response:", JSON.stringify(result, null, 2));
    
    const response = result.response;
    const text = response.text();
    
    console.log("Generated summary:", text);
    return text;
    
  } catch (error) {
    console.error("Error in aiSummariseCommit:", error);
    
    // More detailed error logging
    if (error instanceof Error) {
      console.error("Error message:", error.message);
      console.error("Error stack:", error.stack);
    }
    
    return '';
  }
};

export async function summariseCode(doc: Document) {
  if (!model) {
    console.error("Model not initialized");
    return '';
  }

  try {
    console.log("Getting summary for", doc.metadata.source);
    const code = doc.pageContent.slice(0, 10000);
    
    const prompt = `You are an intelligent senior software engineer who specializes in onboarding junior software engineers onto projects.
You are onboarding a junior software engineer and explaining to them the purpose of this file: ${doc.metadata.source}

Here is the code:
---
${code}
---

Give a concise summary (no more than 100 words) of what this code does and its purpose in the project.`;

    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();
    
    console.log("Generated code summary:", text);
    return text;
    
  } catch (error) {
    console.error("Error in summariseCode:", error);
    return '';
  }
}

export async function generateEmbedding(summary: string) {
  try {
    // For embeddings, use a different model
    const embeddingModel = genAI.getGenerativeModel({
      model: "text-embedding-004" // Make sure this model is available
    });
    
    console.log("Generating embedding for:", summary.substring(0, 100) + "...");
    
    const result = await embeddingModel.embedContent(summary);
    
    // Log embedding info
    console.log("Embedding generated, dimensions:", result.embedding.values?.length);
    
    return result.embedding.values || [];
    
  } catch (error) {
    console.error("Error in generateEmbedding:", error);
    return [];
  }
}