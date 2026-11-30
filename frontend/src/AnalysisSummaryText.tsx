export function AnalysisSummaryText({ text }: { text?: string }) {
  const conclusion = text?.trim();
  if (!conclusion) return null;
  if (conclusion.length <= 96) return <p className="analysis-summary-description">{conclusion}</p>;
  return (
    <details className="analysis-summary-details">
      <summary className="analysis-summary-description">
        <span>{conclusion}</span>
        <span className="analysis-summary-expand">展开结论</span>
        <span className="analysis-summary-collapse">收起结论</span>
      </summary>
    </details>
  );
}
