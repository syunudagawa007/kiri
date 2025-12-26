import { GoogleGenAI, Type, Schema } from "@google/genai";
import { ClipSuggestion } from "../types";

export const generateClips = async (
  context: string,
  count: number,
  videoTimeRange: string,
  videoDuration: number,
  targetClipDuration: number
): Promise<ClipSuggestion[]> => {
  try {
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
      throw new Error("API Key is missing");
    }

    const ai = new GoogleGenAI({ apiKey });

    // Define the schema for the output
    const clipSchema: Schema = {
      type: Type.OBJECT,
      properties: {
        clips: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: "A catchy, viral-optimized title for the clip (Japanese)" },
              startTime: { type: Type.STRING, description: "Start timestamp format MM:SS" },
              endTime: { type: Type.STRING, description: "End timestamp format MM:SS" },
              duration: { type: Type.STRING, description: "Duration in seconds" },
              reason: { type: Type.STRING, description: "Why this clip is interesting (Japanese)" },
              viralityScore: { type: Type.INTEGER, description: "Score from 1-100 based on engagement potential" },
            },
            required: ["title", "startTime", "endTime", "duration", "reason", "viralityScore"],
          },
        },
      },
    };

    const durationMinutes = Math.floor(videoDuration / 60);
    const durationSeconds = Math.floor(videoDuration % 60);

    const prompt = `
      You are an expert video editor specializing in "Kirinuki" (viral clipped videos) for YouTube Shorts and TikTok.
      
      Task: Create ${count} distinct viral clip ideas based on the provided context/transcript of a video.
      
      Video Information:
      - Total Duration: ${durationMinutes} minutes ${durationSeconds} seconds.
      - User Focus Range: ${videoTimeRange || "Entire video"}.
      
      CRITICAL: Do not generate timestamps that exceed the total video duration.
      
      The context provided by the user (Description/Transcript):
      "${context}"
      
      If the context is sparse, infer generic high-engagement segments typical for this type of content (e.g., "Funny moment", "Sudden realization", "Intense debate") but ensure they fit loosely within the likely structure of such a video.
      
      Requirements:
      1. Titles must be click-baity and in Japanese.
      2. Segments should be approximately ${targetClipDuration} seconds long (allow +/- 5-10 seconds variance for better cuts).
      3. Return exactly ${count} clips.
      4. Virality score should be realistic (mix of high and medium).
    `;

    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: clipSchema,
      },
    });

    const jsonText = response.text || "{}";
    const parsed = JSON.parse(jsonText);

    // Add IDs for React keys
    return (parsed.clips || []).map((clip: any, index: number) => ({
      ...clip,
      id: `clip-${Date.now()}-${index}`
    }));

  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
};