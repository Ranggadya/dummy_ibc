package main

import (
	"encoding/json"
	"fmt"
	"time"
)

/*  Helper Functions buat parsing kolom JSON API */

func asString(m map[string]any, k string) *string {
	if v, ok := m[k]; ok && v != nil {
		switch t := v.(type) {
		case string:
			s := t
			return &s
		case float64:
			s := fmt.Sprintf("%v", t)
			return &s
		default:
			b, _ := json.Marshal(v)
			s := string(b)
			return &s
		}
	}
	return nil
}

func asFloat(m map[string]any, k string) *float64 {
	if v, ok := m[k]; ok && v != nil {
		switch t := v.(type) {
		case float64:
			f := t
			return &f
		case int64:
			f := float64(t)
			return &f
		case json.Number:
			if fv, err := t.Float64(); err == nil {
				f := fv
				return &f
			}
		}
	}
	return nil
}

func asBool(m map[string]any, k string) *bool {
	if v, ok := m[k]; ok && v != nil {
		switch t := v.(type) {
		case bool:
			b := t
			return &b
		case string:
			if t == "true" || t == "1" || t == "Y" || t == "y" {
				b := true
				return &b
			}
			if t == "false" || t == "0" || t == "N" || t == "n" {
				b := false
				return &b
			}
		case float64:
			b := t != 0
			return &b
		}
	}
	return nil
}

// ambil waktu dari map JSON (multi format)
func asTime(m map[string]any, k string) *time.Time {
	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02",
	}
	if v, ok := m[k]; ok && v != nil {
		if s, ok := v.(string); ok && s != "" {
			for _, lf := range layouts {
				if ts, err := time.Parse(lf, s); err == nil {
					return &ts
				}
			}
		}
	}
	return nil
}
