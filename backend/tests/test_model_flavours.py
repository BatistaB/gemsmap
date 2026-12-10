"""Models written by tools other than COBRApy: ecGEM splitters, pyTFA, MATLAB exports.

COBRApy keeps `model.compartments` as {id: name}, but it passes a JSON file's own values through
untouched. A model written by pyTFA carries an object per compartment
({symbol, name, pH, ionicStr, c_min, c_max, membranePot}); sent to the UI as-is it crashed the
COBRAGUI inspector ("Objects are not valid as a React child"). Compartment names must stay text,
whatever the file holds.
"""
import io
import json

import cobra
import pytest

from cobragui.services.model_service import compartment_name, known_compartments

BASE = {
    "id": "mini",
    "name": "mini",
    "version": "1",
    "compartments": {"c": "cytosol", "e": "extracellular"},
    "genes": [{"id": "g1", "name": "g1"}],
    "metabolites": [
        {"id": "pyr_c", "name": "pyruvate", "compartment": "c", "formula": "C3H3O3", "charge": -1},
        {"id": "glc_e", "name": "glucose", "compartment": "e", "formula": "C6H12O6", "charge": 0},
    ],
    "reactions": [
        {"id": "EX_glc_e", "name": "glucose exchange", "metabolites": {"glc_e": -1},
         "lower_bound": -10.0, "upper_bound": 1000.0, "gene_reaction_rule": ""},
    ],
}

PYTFA_COMPARTMENTS = {
    "c": {"symbol": "c", "name": "cytosol", "pH": 7.2, "ionicStr": 0.25,
          "c_min": 1e-07, "c_max": 0.01, "membranePot": {"c": 0.0, "e": 150.0}},
    "e": {"symbol": "e", "name": "", "pH": 6.0, "ionicStr": 0.25,
          "c_min": 1e-07, "c_max": 0.01, "membranePot": {"c": -150.0, "e": 0.0}},
}


def load(compartments) -> cobra.Model:
    doc = {**BASE, "compartments": compartments}
    return cobra.io.load_json_model(io.StringIO(json.dumps(doc)))


def test_cobrapy_compartments_are_unchanged():
    assert known_compartments(load(BASE["compartments"])) == {"c": "cytosol", "e": "extracellular"}


def test_pytfa_compartments_become_names():
    comps = known_compartments(load(PYTFA_COMPARTMENTS))
    assert all(isinstance(v, str) for v in comps.values())
    assert comps["c"] == "cytosol"
    # no name in the file: the id stands in, so nothing is ever shown as a raw object
    assert comps["e"] == "e"


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("cytosol", "cytosol"),
        ("", "fb"),
        ({"symbol": "c", "name": "cytosol", "pH": 7.2}, "cytosol"),
        ({"symbol": "c", "pH": 7.2}, "c"),
        ({"pH": 7.2}, "fb"),
        (None, "fb"),
        (7, "7"),
    ],
)
def test_compartment_name(value, expected):
    assert compartment_name(value, "fb") == expected
