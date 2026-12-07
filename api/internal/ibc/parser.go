package ibc

import (
	"encoding/csv"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"
)

type TankRow struct {
	IBCNo     string
	ItemCode  string
	BatchNo   string
	WeightKg  *float64
	Cleaned   string
	Status    string
	UpdatedAt time.Time
}

func isCampaign(item string) bool {
	item = strings.ToUpper(strings.TrimSpace(item))
	return item == "PEBJ3" || item == "PBSJ1"
}

func parseFloat(s string) *float64 {
	s = strings.TrimSpace(strings.ReplaceAll(s, ",", ""))
	re := regexp.MustCompile(`-?\d+(\.\d+)?`)
	m := re.FindString(s)
	if m == "" {
		return nil
	}
	v, err := strconv.ParseFloat(m, 64)
	if err != nil {
		return nil
	}
	return &v
}

func fileModTime(path string) time.Time {
	fi, err := os.Stat(path)
	if err == nil {
		mt := fi.ModTime()
		if mt.Year() > 2000 {
			return mt
		}
	}
	return time.Now()
}

func parseTimeString(s string) (time.Time, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, false
	}

	s = strings.ReplaceAll(s, " +00", "+00:00")
	s = strings.ReplaceAll(s, "+00", "+00:00")
	s = strings.ReplaceAll(s, "+00:00:00", "+00:00")

	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05.999999999Z07:00",
		"2006-01-02 15:04:05.999999Z07:00",
		"2006-01-02 15:04:05.99999Z07:00",
		"2006-01-02 15:04:05.9999Z07:00",
		"2006-01-02 15:04:05.999Z07:00",
		"2006-01-02 15:04:05Z07:00",
		"2006-01-02 15:04:05",
		"2006-01-02",
	}

	for _, lf := range layouts {
		if ts, err := time.Parse(lf, s); err == nil {
			if ts.Year() > 2000 {
				return ts, true
			}
		}
	}

	return time.Time{}, false
}

func findTimeColumn(index map[string]int) int {
	cands := []string{
		"updated_at", "updated at", "update time", "updated time",
		"report_time", "report time",
		"timestamp", "time", "datetime", "date time",
		"blending_end_time", "blending end time",
		"end_time", "end time",
	}

	for _, k := range cands {
		if v, ok := index[strings.ToLower(strings.TrimSpace(k))]; ok {
			return v
		}
	}
	return -1
}

func FromXLSX(path string) ([]TankRow, error) {
	f, err := excelize.OpenFile(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	sheet := f.GetSheetName(0)
	rows, err := f.GetRows(sheet)
	if err != nil {
		return nil, err
	}
	if len(rows) < 3 {
		return nil, errors.New("xlsx header not found")
	}

	hdr := rows[2]
	index := map[string]int{}
	for i, h := range hdr {
		index[strings.ToLower(strings.TrimSpace(h))] = i
	}
	idx := func(name string) int {
		if v, ok := index[strings.ToLower(strings.TrimSpace(name))]; ok {
			return v
		}
		return -1
	}

	timeIdx := findTimeColumn(index)
	fallbackTS := fileModTime(path)

	var out []TankRow
	for r := 3; r < len(rows); r++ {
		row := rows[r]
		get := func(i int) string {
			if i < 0 || i >= len(row) {
				return ""
			}
			return strings.TrimSpace(row[i])
		}

		ibc := get(idx("ibc no"))
		if ibc == "" {
			ibc = get(idx("ibc tank"))
		}
		if ibc == "" {
			continue
		}

		item := get(idx("item code"))
		weight := parseFloat(get(idx("weight")))
		cleaned := get(idx("cleaned"))
		status := strings.ToLower(get(idx("status")))
		batchNo := get(idx("batch no"))

		ts := fallbackTS
		if timeIdx >= 0 {
			if tsv, ok := parseTimeString(get(timeIdx)); ok {
				ts = tsv
			}
		}

		out = append(out, TankRow{
			IBCNo:     ibc,
			ItemCode:  item,
			BatchNo:   batchNo,
			WeightKg:  weight,
			Cleaned:   cleaned,
			Status:    status,
			UpdatedAt: ts,
		})
	}
	return out, nil
}

func FromCSV(path string) ([]TankRow, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	r := csv.NewReader(f)
	r.TrimLeadingSpace = true

	hdr, err := r.Read()
	if err != nil {
		return nil, err
	}

	index := map[string]int{}
	for i, h := range hdr {
		index[strings.ToLower(strings.TrimSpace(h))] = i
	}

	get := func(rec []string, key string) string {
		if i, ok := index[strings.ToLower(strings.TrimSpace(key))]; ok && i < len(rec) {
			return strings.TrimSpace(rec[i])
		}
		return ""
	}

	// cari kolom waktu
	timeIdx := findTimeColumn(index)
	fallbackTS := fileModTime(path)

	var out []TankRow
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}

		ibc := get(rec, "ibc no")
		if ibc == "" {
			ibc = get(rec, "ibc tank")
		}
		if ibc == "" {
			continue
		}

		item := get(rec, "item code")
		weight := parseFloat(get(rec, "weight"))
		cleaned := get(rec, "cleaned")
		status := strings.ToLower(get(rec, "status"))
		batchNo := get(rec, "batch no")

		ts := fallbackTS
		if timeIdx >= 0 && timeIdx < len(rec) {
			if tsv, ok := parseTimeString(rec[timeIdx]); ok {
				ts = tsv
			}
		}

		out = append(out, TankRow{
			IBCNo:     ibc,
			ItemCode:  item,
			BatchNo:   batchNo,
			WeightKg:  weight,
			Cleaned:   cleaned,
			Status:    status,
			UpdatedAt: ts,
		})
	}
	return out, nil
}

func ParseAny(path string) ([]TankRow, error) {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".xlsx", ".xls":
		return FromXLSX(path)
	case ".csv":
		return FromCSV(path)
	default:
		return nil, errors.New("unsupported file")
	}
}
