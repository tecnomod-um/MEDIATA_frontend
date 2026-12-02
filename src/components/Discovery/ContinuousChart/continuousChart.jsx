import useFeatureSelectionGesture from "../useFeatureSelectionGesture";
import { useDiscoveryUiTarget } from '../../../context/safeUiIntentContext';
import React, { useRef, useEffect, useMemo } from "react";
import { Bar } from "react-chartjs-2";
import ContinuousChartStyles from "./continuousChart.module.css";
import ChartOverviewStyles from "../chartOverview.module.css";
import { Chart as ChartJS, registerables } from "chart.js";
import { distributionTitle } from "../discoveryStatistics";
import { sourceLabel } from "../CombinedStatistics/exact/combinedStatistics";

ChartJS.register(...registerables);

// Display for the continuous features' histogram
const ContinuousChart = React.memo(
  ({ feature, showOutliers, onClick, onDoubleClick, isSelected, inOverview, filterDescription }) => {
    const chartRef = useRef(null);
    const uiTarget = useDiscoveryUiTarget(feature, inOverview, onClick, isSelected);
    const selectionGesture = useFeatureSelectionGesture(onClick, onDoubleClick);
    const histogram = feature.histogram;
    const binRanges = useMemo(() => feature.binRanges || [], [feature.binRanges]);

    const labels = useMemo(() => {
      return histogram
        ? Array.from({ length: histogram.length }, (_, i) => binRanges[i])
        : [];
    }, [histogram, binRanges]);

    const dataPoints = useMemo(() => histogram || [], [histogram]);

    const filteredLabels = useMemo(() => {
      if (!showOutliers) {
        const outliersSet = new Set(feature.outliers);
        return labels.filter((_, index) => !outliersSet.has(dataPoints[index]));
      }
      return labels;
    }, [showOutliers, labels, dataPoints, feature.outliers]);

    const filteredDataPoints = useMemo(() => {
      if (!showOutliers) {
        const outliersSet = new Set(feature.outliers);
        return dataPoints.filter((value) => !outliersSet.has(value));
      }
      return dataPoints;
    }, [showOutliers, dataPoints, feature.outliers]);

    const chartData = useMemo(
      () => ({
        labels: filteredLabels,
        datasets: [
          {
            label: feature.featureName,
            data: filteredDataPoints,
            backgroundColor: "rgba(255, 159, 64, 0.2)",
            borderColor: "rgba(255, 159, 64, 1)",
            borderWidth: 1,
          },
        ],
      }),
      [filteredLabels, filteredDataPoints, feature.featureName]
    );

    const chartOptions = useMemo(
      () => ({
        responsive: true,
        maintainAspectRatio: !inOverview,
        animation: true,
        scales: {
          y: { beginAtZero: true },
        },
        plugins: {
          legend: { display: false },
          title: { display: true, text: distributionTitle(feature, filterDescription) },
          tooltip: {
            callbacks: {
              title: (tooltipItems) => {
                const labelIndex = tooltipItems[0].dataIndex;
                return binRanges[labelIndex] || "";
              },
              label: () => null,
            },
          },
        },
      }),
      [feature, binRanges, filterDescription, inOverview]
    );

    useEffect(() => {
      const handleResize = () => {
        if (chartRef.current) chartRef.current.resize();
      };
      window.addEventListener("resize", handleResize);
      return () => window.removeEventListener("resize", handleResize);
    }, []);

    useEffect(() => {
      if (chartRef.current) chartRef.current.update();
    }, [chartData]);

    return (
      <div
        className={`${ContinuousChartStyles.chartContainer} ${inOverview ? ChartOverviewStyles.overview : ""
          } ${isSelected ? ContinuousChartStyles.selected : ""}`}
        data-feature-selection
        {...uiTarget}
        {...selectionGesture}
          role="button"
        aria-pressed={!!isSelected}
        tabIndex={0}
        aria-label={`Chart for ${feature.featureName}`}
        title={[
          onClick && "Long press or Ctrl/Cmd-click to select multiple features",
          filterDescription && `Filtered records: ${filterDescription}`,
          feature.histogramStatus === "COARSENED" && "Adjacent histogram ranges were combined to avoid small cells.",
        ].filter(Boolean).join("\n") || undefined}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick && onClick(e);
          }
        }}
      >
        {histogram?.length ? <Bar ref={chartRef} data={chartData} options={chartOptions} /> : (
          <div className={ContinuousChartStyles.unavailable}>
            <strong>{feature.originalName || feature.featureName}{filterDescription ? " *" : ""}</strong>
            {feature.fileName && <span>{sourceLabel(feature)}</span>}
            <span role="status">Histogram unavailable for this cohort</span>
          </div>
        )}
      </div>
    );
  }
);

export default ContinuousChart;
