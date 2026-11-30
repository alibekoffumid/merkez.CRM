import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Banknote, Check, X } from 'lucide-react-native';
import { getLocalDateStr, openingCashService } from '../services/openingCashService';

interface OpeningCashModalProps {
  visible: boolean;
  onClose: () => void;
  warehouseId?: string | null;
  warehouseName?: string | null;
  dateStr?: string;
  initialAmount?: number;
  updatedBy?: string | null;
  staffName?: string;
  onSaved?: (saved: { opening_cash: number; updated_by: string | null }) => void;
}

export const OpeningCashModal: React.FC<OpeningCashModalProps> = ({
  visible,
  onClose,
  warehouseId,
  warehouseName,
  dateStr = getLocalDateStr(),
  initialAmount = 0,
  updatedBy = null,
  staffName = 'Kassir',
  onSaved,
}) => {
  const [amountInput, setAmountInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setAmountInput(initialAmount > 0 ? String(initialAmount) : '');
    }
  }, [visible, initialAmount]);

  const handleSave = async () => {
    const raw = amountInput.trim().replace(',', '.');
    const parsed = raw === '' ? 0 : parseFloat(raw);
    if (isNaN(parsed) || parsed < 0) {
      Alert.alert('Xəta', 'Düzgün məbləğ daxil edin (məsələn: 120)');
      return;
    }

    setSaving(true);
    try {
      const saved = await openingCashService.saveOpeningCash({
        warehouseId,
        dateStr,
        amount: parsed,
        staffName,
      });
      onSaved?.({ opening_cash: saved.opening_cash, updated_by: saved.updated_by });
      onClose();
    } catch (e: any) {
      Alert.alert('Xəta', e?.message || 'Kassa qalığı saxlanıla bilmədi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity style={styles.backdropTouch} activeOpacity={1} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <View style={styles.iconBox}>
                <Banknote size={20} color="#0284C7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Səhər Açılış Kassası</Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {warehouseName || 'Aktiv filial'} • {dateStr}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <X size={18} color="#6B7280" />
            </TouchableOpacity>
          </View>

          <Text style={styles.helperText}>
            Səhər işə başlayanda kassada olan faktiki nağd pulu daxil edin (yalnız nağd pullar üçün).
            Gün sonunda yekun nağd məbləğ bu qalıq üzərindən hesablanacaq.
          </Text>

          {updatedBy ? (
            <Text style={styles.metaNote}>Son qeyd edən: {updatedBy}</Text>
          ) : null}

          <View style={styles.inputRow}>
            <Text style={styles.currencySign}>₼</Text>
            <TextInput
              style={styles.input}
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder="0.00"
              placeholderTextColor="#9CA3AF"
              keyboardType="decimal-pad"
              autoFocus
            />
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={saving}>
              <Text style={styles.cancelText}>Ləğv et</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.65 }]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Check size={16} color="#fff" />
                  <Text style={styles.saveText}>Yadda saxla</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  backdropTouch: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperText: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 17,
    marginBottom: 8,
  },
  metaNote: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284C7',
    marginBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    backgroundColor: '#F0F9FF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  currencySign: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0284C7',
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    padding: 0,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  saveBtn: {
    flex: 1.4,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
