import React, { useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import RowFilterEditor, { newRowFilter, rowFilterPayload, validateRowFilter } from "./rowFilterEditor";
import CleanPanel from "./cleanPanel";
import { toast } from "react-toastify";
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function Editor() {
  const [value,setValue] = useState(newRowFilter());
  return <RowFilterEditor value={value} onChange={setValue} disabled={false} />;
}
describe("Cleaning row filter", () => {
  it("keeps one numeric condition with explicit alternative column names", () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age at injury"}});
    fireEvent.click(screen.getByText("Other column names"));
    fireEvent.change(screen.getByLabelText("Other column names 1"),{target:{value:"AGEINJURY\nAge in years\n\nAGEINJURY"}});
    expect(screen.getByLabelText("Type 1")).toHaveValue("DECIMAL");
    const filter=newRowFilter(); filter.rules[0].alternativeColumns=["AGEINJURY","Age in years","","AGEINJURY"];
    expect(rowFilterPayload(filter).rules[0].alternativeColumns).toEqual(["AGEINJURY","Age in years"]);
  });
  it("uses a switch that preserves conditions and is disabled while cleaning", () => {
    const props={show:true,busy:false,selectedCount:1,onApply:vi.fn(),onClose:vi.fn()};
    const {rerender}=render(<CleanPanel {...props} />);
    const toggle=screen.getByRole("switch",{name:"Filter rows"});
    expect(toggle).not.toBeChecked();
    expect(screen.getByLabelText("Column 1")).toBeDisabled();
    fireEvent.click(screen.getByText("Filter rows",{selector:"label"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age"}});
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Column 1")).toBeDisabled();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(screen.getByLabelText("Column 1")).toHaveValue("Age");
    rerender(<CleanPanel {...props} busy />);
    expect(toggle).toBeDisabled();
    expect(screen.getByLabelText("Column 1")).toBeDisabled();
  });
  it("ignores blank lines in category sets without changing the editable rule", () => {
    const filter=newRowFilter();
    Object.assign(filter.rules[0],{column:"Group",type:"CATEGORY",operator:"IN",values:["A,B",""," C ",""]});
    const request=rowFilterPayload(filter);
    expect(request.rules[0].values).toEqual(["A,B"," C "]);
    expect(filter.rules[0].values).toHaveLength(4);
    expect(validateRowFilter(request)).toBeNull();
  });
  it("submits a complete remove-under-17 cleaning request", () => {
    const onApply=vi.fn();
    render(<CleanPanel show busy={false} selectedCount={2} onApply={onApply} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.change(screen.getByLabelText("Column 1"),{target:{value:"Age"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"17"}});
    fireEvent.click(screen.getByTitle("Apply cleaning to selected files"));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({filterRows:true,rowFilter:{action:"REMOVE",match:"ALL",invalidPolicy:"FAIL",
      rules:[expect.objectContaining({column:"Age",type:"DECIMAL",operator:"LT",values:["17"]})]}}));
  });
  it("prevents incomplete conditions from reaching the server", () => {
    const onApply=vi.fn(); render(<CleanPanel show selectedCount={1} onApply={onApply} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch",{name:"Filter rows"}));
    fireEvent.click(screen.getByTitle("Apply cleaning to selected files"));
    expect(onApply).not.toHaveBeenCalled(); expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("column"));
  });
  it("maintains conditions, range values, category sets and source date format independently", () => {
    render(<Editor />);
    fireEvent.change(screen.getByLabelText("Type 1"),{target:{value:"DECIMAL"}});
    fireEvent.change(screen.getByLabelText("Condition 1"),{target:{value:"BETWEEN"}});
    fireEvent.change(screen.getByLabelText("Value 1"),{target:{value:"16,5"}});
    fireEvent.change(screen.getByLabelText("Upper value 1"),{target:{value:"17.25"}});
    fireEvent.click(screen.getByRole("button",{name:"Add condition"}));
    fireEvent.change(screen.getByLabelText("Type 2"),{target:{value:"CATEGORY"}});
    fireEvent.change(screen.getByLabelText("Condition 2"),{target:{value:"IN"}});
    fireEvent.change(screen.getByLabelText("Values 2"),{target:{value:"A,B\nC"}});
    expect(screen.getByLabelText("Values 2")).toHaveValue("A,B\nC");
    fireEvent.click(screen.getByRole("button",{name:"Add condition"}));
    fireEvent.change(screen.getByLabelText("Type 3"),{target:{value:"DATE"}});
    fireEvent.change(screen.getByLabelText("Date format 3"),{target:{value:"DD/MM/YYYY"}});
    fireEvent.change(screen.getByLabelText("Value 3"),{target:{value:"2024-02-29"}});
    expect(screen.getByLabelText("Value 1")).toHaveValue("16,5");
    expect(screen.getByLabelText("Upper value 1")).toHaveValue("17.25");
    fireEvent.click(screen.getByRole("button",{name:"Remove condition 2"}));
    expect(screen.getByLabelText("Type 2")).toHaveValue("DATE");
    expect(screen.getByLabelText("Date format 2")).toHaveValue("DD/MM/YYYY");
  });
  it("supports missing checks without a value and disables editing while busy", () => {
    const filter=newRowFilter(); filter.rules[0].column="Age"; filter.rules[0].operator="IS_MISSING"; filter.rules[0].values=[];
    expect(validateRowFilter(filter)).toBeNull();
    render(<RowFilterEditor value={filter} onChange={vi.fn()} disabled />);
    expect(screen.queryByLabelText("Value 1")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Column 1")).toBeDisabled();
    expect(screen.getByRole("button",{name:"Add condition"})).toBeDisabled();
  });
});
