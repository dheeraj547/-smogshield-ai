"""Lightweight TF-IDF RAG retriever over verified health & environmental knowledge base."""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from .config import KNOWLEDGE_BASE_DIR
from .schemas import RagCitation

_TOKEN_RE = re.compile(r"[a-z0-9]{2,}")
_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "into", "your", "when", "during", "have", "can", "not", "all", "more", "than",
    "also", "most", "use", "using", "high", "low", "air",
}


@dataclass
class KnowledgeChunk:
    source_title: str
    section_title: str
    text: str
    tf: dict[str, float]


def _tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN_RE.findall(text.lower()) if t not in _STOPWORDS]


class CleanAirRAG:
    """In-memory TF-IDF cosine retriever over curated markdown guidelines."""

    def __init__(self, kb_dir: Path = KNOWLEDGE_BASE_DIR) -> None:
        self.kb_dir = kb_dir
        self.chunks: list[KnowledgeChunk] = []
        self.idf: dict[str, float] = {}
        self._load_knowledge_base()

    def _load_knowledge_base(self) -> None:
        if not self.kb_dir.exists():
            return
        raw_docs: list[tuple[str, str, str]] = []
        for md_path in sorted(self.kb_dir.glob("*.md")):
            content = md_path.read_text(encoding="utf-8")
            lines = content.splitlines()
            doc_title = md_path.stem.replace("_", " ").title()
            for line in lines:
                if line.startswith("# "):
                    doc_title = line[2:].strip()
                    break

            current_section = "Overview"
            buffer: list[str] = []
            for line in lines:
                if line.startswith("## "):
                    if buffer:
                        text = "\n".join(buffer).strip()
                        if len(text) > 40:
                            raw_docs.append((doc_title, current_section, text))
                        buffer = []
                    current_section = line[3:].strip()
                elif not line.startswith("# "):
                    buffer.append(line)
            if buffer:
                text = "\n".join(buffer).strip()
                if len(text) > 40:
                    raw_docs.append((doc_title, current_section, text))

        df: Counter[str] = Counter()
        tokenized_chunks: list[tuple[str, str, str, list[str]]] = []
        for doc_title, sec, text in raw_docs:
            tokens = _tokenize(f"{doc_title} {sec} {text}")
            tokenized_chunks.append((doc_title, sec, text, tokens))
            for tok in set(tokens):
                df[tok] += 1

        total_docs = max(1, len(tokenized_chunks))
        self.idf = {tok: math.log((total_docs + 1) / (freq + 1)) + 1.0 for tok, freq in df.items()}

        self.chunks = []
        for doc_title, sec, text, tokens in tokenized_chunks:
            counts = Counter(tokens)
            total = max(1, len(tokens))
            tf = {tok: (cnt / total) * self.idf.get(tok, 1.0) for tok, cnt in counts.items()}
            self.chunks.append(KnowledgeChunk(doc_title, sec, text, tf))

    def retrieve(self, query: str, top_k: int = 4) -> list[RagCitation]:
        if not self.chunks:
            return []
        q_tokens = _tokenize(query)
        q_counts = Counter(q_tokens)
        q_total = max(1, len(q_tokens))
        q_vec = {tok: (cnt / q_total) * self.idf.get(tok, 1.0) for tok, cnt in q_counts.items()}
        q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

        scored: list[tuple[float, KnowledgeChunk]] = []
        for chunk in self.chunks:
            dot = sum(q_vec[t] * chunk.tf.get(t, 0.0) for t in q_vec)
            c_norm = math.sqrt(sum(v * v for v in chunk.tf.values())) or 1.0
            score = dot / (q_norm * c_norm)
            scored.append((score, chunk))

        scored.sort(key=lambda item: item[0], reverse=True)
        results: list[RagCitation] = []
        for score, chunk in scored[:top_k]:
            clean_excerpt = " ".join(chunk.text.replace("- ", "").splitlines())
            if len(clean_excerpt) > 320:
                clean_excerpt = clean_excerpt[:317].rstrip() + "..."
            results.append(
                RagCitation(
                    source_title=f"{chunk.source_title} — {chunk.section_title}",
                    excerpt=clean_excerpt,
                    relevance_score=round(float(score), 3),
                )
            )
        return results


rag_engine = CleanAirRAG()
